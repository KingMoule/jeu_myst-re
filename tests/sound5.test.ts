import { describe, expect, it } from 'vitest';
import { Ambience, ZONE_STINGS } from '../src/audio/ambience';
import { BATTLE_R, newHearing, recentTrades, scanRealm, type Hearing } from '../src/audio/hearing';
import { LUTE, RealmSound, VOICE_CAPS, voicePitch } from '../src/audio/realm';
import {
  BATTLE,
  CRACKLE,
  IDLE_STOP,
  MARKET,
  RAIN,
  WIND_LEVEL,
  battleRate,
  bustleGain,
  clinks,
  crackleRate,
  croftGain,
  eaveRate,
  guestPlaysLute,
  gust,
  humTonic,
  listening,
  marketBusy,
  rainGain,
  renderRain,
  whistleGain,
  windGain,
  windHz,
} from '../src/audio/scene';
import { CAMP_REF } from '../src/game/camps';
import { Game } from '../src/game/game';
import { homeRuntime } from '../src/game/homestead';
import { exportSave, importSave, newGame } from '../src/game/save';
import { SEASON_LEN } from '../src/game/seasons';

// ------------------------------------------------------------------ a stub AudioContext that counts what stops

class Param {
  target: number;
  constructor(public value = 0) {
    this.target = value;
  }
  setValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number) {
    this.target = v;
    return this;
  }
  linearRampToValueAtTime() {
    return this;
  }
  exponentialRampToValueAtTime() {
    return this;
  }
}

class Node {
  cut = 0;
  [k: string]: any;
  connect(n: Node) {
    return n;
  }
  disconnect() {
    this.cut++;
  }
}

class Ctx {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  destination = new Node();
  made = { osc: 0, src: 0, buffer: 0 };
  /** Persistent sources running (started and not yet stopped), and stops so far. */
  live = new Set<Node>();
  stops = 0;
  private source(n: Node) {
    n.start = () => this.live.add(n);
    n.stop = () => {
      if (this.live.delete(n)) this.stops++;
    };
    return n;
  }
  createGain() {
    return Object.assign(new Node(), { gain: new Param(1) });
  }
  createOscillator() {
    this.made.osc++;
    return this.source(Object.assign(new Node(), { frequency: new Param(440), detune: new Param(0), type: 'sine' }));
  }
  createBiquadFilter() {
    return Object.assign(new Node(), { frequency: new Param(350), Q: new Param(1), gain: new Param(0), type: 'lowpass' });
  }
  createBufferSource() {
    this.made.src++;
    return this.source(Object.assign(new Node(), { buffer: null, loop: false, loopStart: 0 }));
  }
  createBuffer(_ch: number, len: number, sr: number) {
    this.made.buffer++;
    const d = new Float32Array(len);
    return { length: len, sampleRate: sr, duration: len / sr, getChannelData: () => d };
  }
  createStereoPanner() {
    return Object.assign(new Node(), { pan: new Param(0) });
  }
  createDelay() {
    return Object.assign(new Node(), { delayTime: new Param(0) });
  }
}

function fakeOut() {
  const ctx = new Ctx();
  const master = ctx.createGain();
  return { ctx, out: { ctx: ctx as unknown as AudioContext, master: master as unknown as GainNode } };
}

/** Out in the Greenwood by day, calm air, nobody around. */
function quiet(): Hearing {
  const h = newHearing();
  h.x = 50;
  h.y = 50;
  h.zone = 1;
  return h;
}

/** Run the realm for `secs` seconds in 50 ms frames. */
function run(r: RealmSound, ctx: Ctx, h: Hearing, out: ReturnType<typeof fakeOut>['out'] | null, secs: number) {
  for (let i = 0; i < secs * 20; i++) {
    ctx.currentTime += 0.05;
    r.update(0.05, h, out);
  }
}

/** A guest's name that hums (or plays the lute). */
const guestName = (lute: boolean) => ['Ash', 'Brannoc', 'Cyra', 'Dolwen', 'Esk', 'Fennick', 'Gilda', 'Hob', 'Ivo', 'Jessa', 'Kell'].find((n) => guestPlaysLute(n) === lute)!;

// ------------------------------------------------------------------ the rules

describe('sound 5: the rules', () => {
  it('the drizzle drums on the roofs inside the walls, softer in the wilds, never below ground', () => {
    expect(rainGain(false, false, true)).toBe(0);
    expect(rainGain(true, true, true)).toBe(0);
    expect(rainGain(true, false, true)).toBe(1);
    expect(rainGain(true, false, false)).toBe(RAIN.wilds);
    expect(RAIN.wilds).toBeLessThan(1);
    expect(eaveRate(true, false, true)).toBeGreaterThan(0);
    expect(eaveRate(true, false, false)).toBe(0);
    expect(eaveRate(false, false, true)).toBe(0);
  });
  it('renders a rain loop: normalized, busy with taps, seamless', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const sr = 8000;
    const y = renderRain(sr, 1, rand);
    expect(y.length).toBe(sr);
    let peak = 0;
    let sq = 0;
    for (const v of y) (peak = Math.max(peak, Math.abs(v))), (sq += v * v);
    expect(peak).toBeCloseTo(1);
    const rms = Math.sqrt(sq / y.length);
    expect(rms).toBeGreaterThan(0.03);
    expect(rms).toBeLessThan(0.5);
    // the loop's end leads into its start
    expect(Math.abs(y[y.length - 1] - y[0])).toBeLessThan(0.3);
  });
  it('the wind follows the gusts, more in the open lands, none below ground', () => {
    expect(gust(0.55)).toBe(0);
    expect(gust(1)).toBeCloseTo(1);
    expect(gust(NaN)).toBe(0);
    expect(windGain(1, 0.55, false)).toBeGreaterThan(0); // a breath even in calm air
    expect(windGain(1, 0.95, false)).toBeGreaterThan(windGain(1, 0.6, false) * 3);
    expect(windGain(4, 0.9, false)).toBeGreaterThan(windGain(0, 0.9, false));
    expect(windGain(4, 1, false)).toBeCloseTo(WIND_LEVEL);
    expect(windGain(4, 1, true)).toBe(0);
    expect(windHz(1)).toBeGreaterThan(windHz(0.55));
    expect(whistleGain(4, 0.6)).toBe(0);
    expect(whistleGain(4, 1)).toBeGreaterThan(whistleGain(0, 1));
  });
  it('the market bustles as much as it trades, more on a festival day, only near the post', () => {
    expect(marketBusy(0, false)).toBe(0);
    expect(marketBusy(MARKET.full, false)).toBe(1);
    expect(marketBusy(MARKET.full * 3, false)).toBe(1);
    expect(marketBusy(60, true)).toBeGreaterThan(marketBusy(60, false));
    expect(bustleGain(0, 1)).toBe(0);
    expect(bustleGain(0.8, 2)).toBeGreaterThan(bustleGain(0.8, 15));
    expect(bustleGain(0.8, MARKET.far)).toBe(0);
    expect(bustleGain(0.8, Infinity)).toBe(0);
    expect(bustleGain(0.05, 2)).toBeLessThan(0.15); // a quiet post is nearly silent
    expect(clinks(0)).toBe(0);
    expect(clinks(0.5)).toBe(1);
    expect(clinks(500)).toBe(3);
  });
  it('a fight is a sparse clatter for one, a din for a crew', () => {
    expect(battleRate(0)).toBe(0);
    expect(battleRate(3)).toBeGreaterThan(battleRate(1));
    expect(battleRate(40)).toBe(battleRate(5));
  });
  it('a guest at the croft sings at night only; each always hums or always plays', () => {
    expect(croftGain(0, 2)).toBe(0);
    expect(croftGain(1, 2)).toBe(1);
    expect(croftGain(1, 10)).toBeGreaterThan(0);
    expect(croftGain(1, 30)).toBe(0);
    expect(guestPlaysLute('Brannoc')).toBe(guestPlaysLute('Brannoc'));
    expect(guestName(true)).toBeTruthy();
    expect(guestName(false)).toBeTruthy();
    for (const n of ['Ash', 'Brannoc', 'Cyra', 'Zed']) {
      const f = humTonic(voicePitch(n));
      expect(f >= 110 && f <= 210).toBe(true);
    }
    expect(crackleRate(1)).toBe(CRACKLE.rate);
    expect(crackleRate(CRACKLE.far)).toBe(0);
  });
  it('listens only with sound on, the tab shown and one of the two settings on', () => {
    expect(listening(true, true, true, false)).toBe(true);
    expect(listening(true, false, true, false)).toBe(true);
    expect(listening(true, true, false, false)).toBe(true);
    expect(listening(false, true, true, false)).toBe(false);
    expect(listening(true, true, true, true)).toBe(false);
    expect(listening(true, false, false, false)).toBe(false);
  });
});

// ------------------------------------------------------------------ what reaches the ears

const SEED = 4404;

function setup() {
  const g = new Game(newGame('Tess', SEED), SEED);
  g.monsters = [];
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = 1e12;
  }
  g.s.rift.active = false;
  const post = g.world.stations.find((s) => s.id === 'market' && !s.site)!;
  g.p.x = post.x + 0.5;
  g.p.y = post.y + 2.5;
  return { g, post };
}

describe('sound 5: what reaches the ears', () => {
  it('hears the Greyrun drizzle in every year, and not in the other seasons', () => {
    const { g } = setup();
    const h = newHearing();
    g.s.time = 0 * SEASON_LEN + 100;
    scanRealm(g, h, 0);
    expect(h.rain).toBe(false);
    g.s.time = 2 * SEASON_LEN + 100;
    scanRealm(g, h, 0);
    expect(h.rain).toBe(true);
    g.s.time = 6 * SEASON_LEN + 100; // the Greyrun of the next year
    scanRealm(g, h, 0);
    expect(h.rain).toBe(true);
    expect(h.settled).toBe(true);
  });
  it('hears how busy the Trading Post is, and its coins change hands', () => {
    const { g } = setup();
    const h = newHearing();
    g.s.time = 10 * 3600; // past the season's opening festival
    g.s.market.history = { ore_copper: [{ t: g.now - 900, p: 3, q: 4 }] } as any;
    scanRealm(g, h, 0, 0.8);
    expect(h.wind).toBe(0.8);
    expect(h.postD).toBeLessThan(MARKET.near + 2);
    expect(h.fest).toBe(false);
    expect(h.busy).toBe(0); // the only trade is older than ten minutes
    expect(h.tax).toBe(0); // the first look counts nothing
    const hist = g.s.market.history as any;
    hist.ore_copper.push({ t: g.now - 200, p: 3, q: 2 }, { t: g.now - 20, p: 3, q: 9 });
    hist.wood_pine = [{ t: g.now - 50, p: 1, q: 5 }];
    expect(recentTrades(hist, g.now, MARKET.window)).toBe(3);
    g.s.market.taxCollected += 4;
    scanRealm(g, h, 0);
    expect(h.busy).toBeCloseTo(marketBusy(3, h.fest));
    expect(h.tax).toBeCloseTo(4);
    scanRealm(g, h, 0);
    expect(h.tax).toBe(0);
    // out in the wilds: no post to hear
    const c = g.world.camps.find((k) => k.zone === 1)!;
    g.p.x = c.x + 0.5;
    g.p.y = c.y + 0.5;
    scanRealm(g, h, 0);
    expect(h.postD).toBe(Infinity);
    expect(h.busy).toBe(0);
    expect(h.settled).toBe(false);
  });
  it('hears a crew in the thick of a camp fight from afar, not one still walking there', () => {
    const { g } = setup();
    const c = g.world.camps.find((k) => k.zone === 1)!;
    g.p.x = c.x + 30.5;
    g.p.y = c.y + 0.5;
    const crew = g.s.agents.slice(0, 3);
    for (const a of crew) {
      Object.assign(a, { online: true, x: c.x + 0.5, y: c.y + 0.5 });
      a.task = { kind: 'fight', ref: CAMP_REF, tx: c.i, until: g.now + 300 };
    }
    const h = newHearing();
    scanRealm(g, h, 0);
    expect(h.battleN).toBe(0); // no foe in reach yet
    for (const a of crew) (g.sim as any).runtime(a).target = { x: c.x + 1.5, y: c.y + 0.5, dead: false };
    scanRealm(g, h, 0);
    expect(h.battleN).toBe(3);
    expect(h.battleD).toBeCloseTo(30);
    expect(h.battleDx).toBeLessThan(0); // to the west: the left
    g.p.x = c.x + BATTLE_R + 5;
    scanRealm(g, h, 0);
    expect(h.battleN).toBe(0);
  });
  it('hears tonight\'s guest at the croft, and the cottage\'s fire once it stands', () => {
    const { g } = setup();
    const croft = g.world.croft!;
    expect(croft).toBeTruthy();
    g.p.x = croft.bx + 5.5;
    g.p.y = croft.by + 3.5;
    const h = newHearing();
    scanRealm(g, h, 1);
    expect(h.fireD).toBe(Infinity); // nothing built
    expect(h.guest).toBeNull();
    g.s.homestead = { lv: { cottage: 1 } } as any;
    const a = g.s.agents[0];
    Object.assign(a, { online: true, x: croft.bx + 6.5, y: croft.by + 3.5 });
    homeRuntime(g).guest = { id: a.id, until: g.now + 600 };
    scanRealm(g, h, 1);
    expect(h.guest).toBe(a);
    expect(h.guestD).toBeCloseTo(1);
    expect(h.fireD).toBeLessThan(CRACKLE.far);
    expect(croftGain(h.night, h.guestD)).toBe(1);
  });
});

// ------------------------------------------------------------------ the voices

describe('sound 5: layers (stubbed AudioContext)', () => {
  it('sets the weather and the market from the hearing', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    const h = quiet();
    run(r, ctx, h, out, 0.1);
    expect(r.levels().rain).toBe(0);
    expect(r.levels().wind).toBeCloseTo(windGain(1, 0.55, false));
    // the drizzle, out in the wilds and then under the roofs
    h.rain = true;
    run(r, ctx, h, out, 0.1);
    expect(r.levels().rain).toBeCloseTo(RAIN.level * RAIN.wilds);
    Object.assign(h, { settled: true, zone: 0 });
    run(r, ctx, h, out, 0.1);
    expect(r.levels().rain).toBeCloseTo(RAIN.level);
    // a gust in the Whitewold
    Object.assign(h, { settled: false, zone: 4, wind: 1, rain: false });
    run(r, ctx, h, out, 0.1);
    expect(r.levels().wind).toBeCloseTo(WIND_LEVEL);
    expect(r.levels().rain).toBe(0);
    // the Trading Post on a busy day, and its fills
    Object.assign(h, { settled: true, zone: 0, wind: 0.55, postD: 3, postDx: 2, busy: 0.8, tax: 10 });
    r.update(0.05, h, out);
    expect(r.levels().bustle).toBeCloseTo(MARKET.level * bustleGain(0.8, 3));
    expect(r.played.clinks).toBe(clinks(10));
    expect(h.tax).toBe(0); // heard once
    ctx.currentTime += 1;
    r.update(0.05, h, out);
    expect(r.played.clinks).toBe(clinks(10));
    // the ambience setting off: the land falls silent
    r.enabled = false;
    run(r, ctx, h, out, 0.1);
    expect(r.levels()).toMatchObject({ rain: 0, wind: 0, bustle: 0 });
  });
  it('hears a far fight, capped, and nothing past its reach', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    const h = quiet();
    Object.assign(h, { battleN: 3, battleD: 30, battleDx: -30 });
    let max = 0;
    for (let i = 0; i < 400; i++) {
      ctx.currentTime += 0.05;
      r.update(0.05, h, out);
      max = Math.max(max, (r as any).caps.battle.busy(ctx.currentTime));
    }
    expect(r.played.battle).toBeGreaterThan(20);
    expect(max).toBeLessThanOrEqual(VOICE_CAPS.battle);
    const n = r.played.battle;
    h.battleD = BATTLE.far + 1;
    run(r, ctx, h, out, 10);
    expect(r.played.battle).toBe(n);
  });
  it('a guest hums or plays the lute at night, behind the Music setting', () => {
    for (const lute of [false, true]) {
      const r = new RealmSound();
      const { ctx, out } = fakeOut();
      const h = quiet();
      Object.assign(h, { night: 1, guest: { name: guestName(lute) }, guestD: 2, guestDx: 1 });
      run(r, ctx, h, out, 30);
      if (lute) {
        expect(r.played.notes).toBeGreaterThan(10);
        expect(r.played.hums).toBe(0);
        expect(r.levels().lute).toBeCloseTo(LUTE.level);
      } else {
        expect(r.played.hums).toBeGreaterThan(1);
        expect(r.played.notes).toBe(0);
        expect(r.levels().hum).toBeGreaterThan(0);
      }
      // Music off: the song stops, the land plays on
      const before = r.played.hums + r.played.notes;
      r.music = false;
      h.rain = true;
      run(r, ctx, h, out, 20);
      expect(r.played.hums + r.played.notes).toBe(before);
      expect(r.levels()).toMatchObject({ hum: 0, lute: 0 });
      expect(r.levels().rain).toBeGreaterThan(0);
      // the land's sounds off, Music on: only the song
      r.music = true;
      r.enabled = false;
      run(r, ctx, h, out, 20);
      expect(r.played.hums + r.played.notes).toBeGreaterThan(before);
      expect(r.levels().rain).toBe(0);
      expect(r.levels().out).toBe(1);
    }
  });
  it('music alone builds nothing until a tune is within earshot', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    r.enabled = false;
    const h = quiet();
    h.rain = true;
    run(r, ctx, h, out, 1);
    expect(r.built()).toEqual([]);
    expect(ctx.made.osc + ctx.made.src).toBe(0);
    r.music = false;
    Object.assign(h, { night: 1, settled: true, hearthD: 2 });
    run(r, ctx, h, out, 1);
    expect(ctx.made.osc + ctx.made.src).toBe(0);
  });
  it('takes a layer down after a while at gain 0, and builds it again when heard', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    const h = quiet();
    h.rain = true;
    run(r, ctx, h, out, 1);
    expect(r.built()).toContain('rain');
    expect(r.built()).toContain('wind');
    const running = ctx.live.size;
    h.rain = false;
    run(r, ctx, h, out, IDLE_STOP - 2);
    expect(r.built()).toContain('rain'); // still fading, kept a while
    run(r, ctx, h, out, 3);
    expect(r.built()).not.toContain('rain');
    expect(r.built()).toContain('wind'); // still sounding
    expect(ctx.live.size).toBeLessThan(running);
    expect(r.stopped).toBe(1);
    h.rain = true;
    run(r, ctx, h, out, 0.1);
    expect(r.built()).toContain('rain');
    expect(r.levels().rain).toBeGreaterThan(0);
  });
  it('with sound off every layer is taken down, oscillators and loops stopped', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    const h = quiet();
    Object.assign(h, { rain: true, riftD: 20, bossD: 30, crowd: 6, night: 1, settled: true, hearthD: 2, postD: 3, busy: 0.6 });
    run(r, ctx, h, out, 2);
    expect(r.built().length).toBeGreaterThanOrEqual(6);
    expect(ctx.live.size).toBeGreaterThan(5);
    run(r, ctx, h, null, IDLE_STOP + 2); // the Sound toggle off: no output
    expect(r.built()).toEqual([]);
    expect(r.levels().out).toBe(0);
    // what may still run are one-shot buffers ending on their own (a lute note, a burst): no loop, no oscillator
    for (const n of ctx.live) expect('buffer' in n && !n.loop).toBe(true);
  });
  it('the land\'s bed swells with the wind and is taken down after a silence', () => {
    const a = new Ambience();
    const { ctx, out } = fakeOut();
    const spec = { freq: 650, q: 0.55, gain: 0.38, gust: 0.6, events: {} };
    a.update(0.05, spec, out, 0.55);
    expect(a.playing).toBe(true);
    const bed = (a as any).bed;
    const calm = bed.gain.gain.target;
    a.update(0.05, spec, out, 1);
    expect(bed.gain.gain.target).toBeGreaterThan(calm);
    // nothing sent again while nothing moves (the timeline does not grow every frame)
    const sends = (a as any).sent.slice();
    a.update(0.05, spec, out, 1);
    expect((a as any).sent).toEqual(sends);
    a.enabled = false;
    for (let i = 0; i < (IDLE_STOP + 1) * 20; i++) (ctx.currentTime += 0.05), a.update(0.05, spec, out, 1);
    expect(a.playing).toBe(false);
    expect(a.stopped).toBe(1);
    a.enabled = true;
    const buffers = ctx.made.buffer;
    a.update(0.05, spec, out, 1);
    expect(a.playing).toBe(true);
    expect(ctx.made.buffer).toBe(buffers); // rebuilt from the kept noise
    // sound off (no output): the same
    for (let i = 0; i < (IDLE_STOP + 1) * 20; i++) (ctx.currentTime += 0.05), a.update(0.05, spec, null, 1);
    expect(a.playing).toBe(false);
  });
  it('the zone figures follow the Music setting, not the land\'s', () => {
    const a = new Ambience();
    const { ctx, out } = fakeOut();
    a.music = false;
    a.sting(ZONE_STINGS[1], out);
    expect(ctx.made.osc).toBe(0);
    a.music = true;
    a.enabled = false;
    a.sting(ZONE_STINGS[1], out);
    expect(ctx.made.osc).toBe(3);
  });
  it('small sounds share one noise buffer', () => {
    const a = new Ambience();
    const { ctx, out } = fakeOut();
    for (let i = 0; i < 30; i++) a.step('grass', out);
    expect(ctx.made.buffer).toBe(1);
  });
});

// ------------------------------------------------------------------ the setting

describe('sound 5: the Music setting', () => {
  it('is on by default and kept in the save', () => {
    const s = newGame('Lyra', 99);
    expect(s.settings.music).toBeUndefined(); // absent: on
    expect(s.settings.music !== false).toBe(true);
    s.settings.music = false;
    const back = importSave(exportSave(s));
    expect(back.settings.music).toBe(false);
    back.settings.music = true;
    expect(importSave(exportSave(back)).settings.music).toBe(true);
  });
});
