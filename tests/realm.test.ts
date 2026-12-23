import { afterEach, describe, expect, it } from 'vitest';
import { CROWD_R, newHearing, scanRealm, type Hearing } from '../src/audio/hearing';
import { LUTE_DRONES, LUTE_PHRASES, LUTE_SCALE, luteHz, pickPhrase, pluckSustain, renderPluck } from '../src/audio/lute';
import {
  BOSS_RUMBLE,
  CROWD_LEVEL,
  LUTE,
  RIFT_RUMBLE,
  RealmSound,
  VOICE_CAPS,
  airCutoff,
  crowdGain,
  falloff,
  luteGain,
  murmurRate,
  panToward,
  rumbleGain,
  stepRate,
  voicePitch,
} from '../src/audio/realm';
import { VoiceCap } from '../src/audio/synth';
import { Sfx } from '../src/audio/sfx';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { spawnWorldBoss } from '../src/game/worldboss';

// ------------------------------------------------------------------ a stub AudioContext (node has no WebAudio)

class FakeParam {
  target: number;
  events = 0;
  constructor(public value = 0) {
    this.target = value;
  }
  setValueAtTime(v: number) {
    this.value = v;
    this.events++;
    return this;
  }
  setTargetAtTime(v: number) {
    this.target = v;
    this.events++;
    return this;
  }
  linearRampToValueAtTime() {
    this.events++;
    return this;
  }
  exponentialRampToValueAtTime() {
    this.events++;
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}

class FakeNode {
  out: FakeNode[] = [];
  [k: string]: any;
  connect(n: FakeNode) {
    this.out.push(n);
    return n;
  }
  disconnect() {}
}

class FakeCtx {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  destination = new FakeNode();
  made = { gain: 0, osc: 0, src: 0, filter: 0, buffer: 0 };
  starts: { kind: string; at: number }[] = [];
  createGain() {
    this.made.gain++;
    return Object.assign(new FakeNode(), { gain: new FakeParam(1) });
  }
  createOscillator() {
    this.made.osc++;
    const n = Object.assign(new FakeNode(), { frequency: new FakeParam(440), type: 'sine' });
    n.start = (at = 0) => this.starts.push({ kind: 'osc', at });
    n.stop = () => {};
    return n;
  }
  createBiquadFilter() {
    this.made.filter++;
    return Object.assign(new FakeNode(), { frequency: new FakeParam(350), Q: new FakeParam(1), gain: new FakeParam(0), type: 'lowpass' });
  }
  createBufferSource() {
    this.made.src++;
    const n = Object.assign(new FakeNode(), { buffer: null, loop: false, loopStart: 0 });
    n.start = (at = 0) => this.starts.push({ kind: n.loop ? 'loop' : 'src', at });
    n.stop = () => {};
    return n;
  }
  createBuffer(_ch: number, len: number, sr: number) {
    this.made.buffer++;
    const d = new Float32Array(len);
    return { length: len, sampleRate: sr, duration: len / sr, getChannelData: () => d };
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(), { pan: new FakeParam(0) });
  }
  createDelay() {
    return Object.assign(new FakeNode(), { delayTime: new FakeParam(0) });
  }
  resume() {
    return Promise.resolve();
  }
}

function fakeOut() {
  const ctx = new FakeCtx();
  const master = ctx.createGain();
  return { ctx, out: { ctx: ctx as unknown as AudioContext, master: master as unknown as GainNode } };
}

/** A quiet hearing: daylight, out in the wilds, nobody around. */
function quiet(): Hearing {
  const h = newHearing();
  h.x = 50;
  h.y = 50;
  return h;
}

// ------------------------------------------------------------------ pure rules

describe('realm sound: the rules', () => {
  it('loudness falls with distance and is gone past the far edge', () => {
    expect(falloff(0, 5, 50)).toBe(1);
    expect(falloff(5, 5, 50)).toBe(1);
    expect(falloff(50, 5, 50)).toBe(0);
    expect(falloff(Infinity, 5, 50)).toBe(0);
    expect(falloff(NaN, 5, 50)).toBe(0);
    let prev = 1;
    for (let d = 5; d <= 50; d += 5) {
      const v = falloff(d, 5, 50);
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
  });
  it('pans by screen position up close and by direction from afar', () => {
    expect(panToward(6, 6)).toBeCloseTo(0.4);
    expect(panToward(-6, 6)).toBeCloseTo(-0.4);
    expect(panToward(0, 30)).toBe(0);
    expect(panToward(-60, 60)).toBeCloseTo(-0.8);
    expect(panToward(30, 60)).toBeCloseTo(0.4);
    expect(panToward(500, 1)).toBe(0.8);
    expect(panToward(Infinity, Infinity)).toBe(0);
  });
  it('far rumbles are heard from afar, louder and brighter when near', () => {
    for (const spec of [RIFT_RUMBLE, BOSS_RUMBLE]) {
      expect(rumbleGain(spec, Infinity)).toBe(0);
      expect(rumbleGain(spec, spec.far + 1)).toBe(0);
      const far = rumbleGain(spec, spec.far * 0.8);
      const mid = rumbleGain(spec, spec.far * 0.4);
      const near = rumbleGain(spec, 1);
      expect(far).toBeGreaterThan(0);
      expect(mid).toBeGreaterThan(far);
      expect(near).toBe(spec.level);
      expect(near).toBeLessThanOrEqual(0.15); // subtle
    }
    expect(airCutoff(0)).toBeCloseTo(180);
    expect(airCutoff(1)).toBeCloseTo(1400);
    expect(airCutoff(0.5)).toBeGreaterThan(180);
  });
  it('one adventurer is no crowd; more of them murmur louder, up to a cap', () => {
    expect(crowdGain(0)).toBe(0);
    expect(crowdGain(1)).toBe(0);
    expect(murmurRate(1)).toBe(0);
    let prev = 0;
    for (let n = 2; n <= 15; n++) {
      expect(crowdGain(n)).toBeGreaterThan(prev);
      prev = crowdGain(n);
    }
    expect(crowdGain(15)).toBe(1);
    expect(crowdGain(80)).toBe(1);
    expect(murmurRate(80)).toBe(murmurRate(12));
    expect(stepRate(0)).toBe(0);
    expect(stepRate(50)).toBe(stepRate(5));
  });
  it('the lute plays only at night, inside the walls, near the hearth', () => {
    expect(luteGain(0, true, 2)).toBe(0); // day
    expect(luteGain(0.4, true, 2)).toBe(0); // dusk
    expect(luteGain(1, false, 2)).toBe(0); // out in the wilds
    expect(luteGain(1, true, 2)).toBe(1);
    expect(luteGain(1, true, 10)).toBeLessThan(1);
    expect(luteGain(1, true, 10)).toBeGreaterThan(0);
    expect(luteGain(1, true, LUTE.far)).toBe(0);
  });
  it('each adventurer keeps their own voice', () => {
    expect(voicePitch('Brannoc')).toBe(voicePitch('Brannoc'));
    const names = ['Ash', 'Brannoc', 'Cyra', 'Dolwen', 'Esk', 'Fennick', 'Gilda', 'Hob'];
    const pitches = names.map(voicePitch);
    for (const p of pitches) expect(p >= 95 && p < 220).toBe(true);
    expect(new Set(pitches).size).toBeGreaterThan(5);
  });
  it('caps voices: a slot is busy until its voice ends', () => {
    const c = new VoiceCap(3);
    expect(c.take(0, 1)).toBe(0);
    expect(c.take(0, 2)).toBe(1);
    expect(c.take(0, 3)).toBe(2);
    expect(c.take(0.5, 1)).toBe(-1);
    expect(c.busy(0.5)).toBe(3);
    expect(c.take(1, 1)).toBe(0); // the first ended
    expect(c.busy(2.5)).toBe(1);
  });
});

describe('realm sound: the lute', () => {
  it('phrases are two bars of six-eight in the mode', () => {
    const scale = new Set<number>(LUTE_SCALE);
    for (const ph of LUTE_PHRASES) {
      expect(ph.reduce((s, [, len]) => s + len, 0)).toBe(12);
      for (const [semi] of ph) expect(scale.has(semi)).toBe(true);
    }
    for (const d of LUTE_DRONES) expect(luteHz(d)).toBeLessThan(luteHz(0));
    expect(luteHz(0)).toBeCloseTo(293.66);
    expect(luteHz(12)).toBeCloseTo(587.32);
  });
  it('never plays the same phrase twice in a row', () => {
    let prev = -1;
    for (let i = 0; i < 300; i++) {
      const p = pickPhrase(prev);
      expect(p).not.toBe(prev);
      expect(p >= 0 && p < LUTE_PHRASES.length).toBe(true);
      prev = p;
    }
    expect(pickPhrase(2, () => 2 / LUTE_PHRASES.length)).not.toBe(2);
  });
  it('a pluck rings at its pitch and dies away', () => {
    const sr = 22050;
    for (const hz of [146.8, 293.66, 440]) {
      const y = renderPluck(hz, sr, 1.4);
      expect(y.length).toBe(Math.floor(sr * 1.4));
      let peak = 0;
      for (const v of y) peak = Math.max(peak, Math.abs(v));
      expect(peak).toBeCloseTo(1);
      const rms = (a: number, b: number) => {
        let s = 0;
        for (let i = a; i < b; i++) s += y[i] * y[i];
        return Math.sqrt(s / (b - a));
      };
      expect(rms(y.length - Math.floor(sr * 0.3), y.length)).toBeLessThan(rms(0, Math.floor(sr * 0.1)) * 0.3);
      // the period: the strongest self-similarity lag around sr / hz
      const p = sr / hz;
      const from = Math.floor(sr * 0.15);
      let best = 0;
      let bestLag = 0;
      for (let lag = Math.floor(p * 0.8); lag <= Math.ceil(p * 1.2); lag++) {
        let s = 0;
        for (let i = from; i < from + 2000; i++) s += y[i] * y[i + lag];
        if (s > best) (best = s), (bestLag = lag);
      }
      expect(Math.abs(bestLag - p)).toBeLessThanOrEqual(1);
    }
    expect(pluckSustain(110)).toBeGreaterThan(pluckSustain(600));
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
  const hearth = g.world.stations.find((s) => s.id === 'hearth' && !s.site)!;
  g.p.x = hearth.x + 0.5;
  g.p.y = hearth.y + 0.5;
  return { g, hearth };
}

describe('realm sound: what reaches the ears', () => {
  it('hears the town hearth inside the walls, and none out in the wilds', () => {
    const { g } = setup();
    const h = newHearing();
    scanRealm(g, h, 1);
    expect(h.settled).toBe(true);
    expect(h.hearthD).toBeLessThan(LUTE.near + 1);
    expect(luteGain(h.night, h.settled, h.hearthD)).toBeGreaterThan(0.5);
    const c = g.world.camps.find((k) => k.zone === 1)!;
    g.p.x = c.x + 0.5;
    g.p.y = c.y + 0.5;
    scanRealm(g, h, 1);
    expect(h.settled).toBe(false);
    expect(h.hearthD).toBe(Infinity);
    expect(luteGain(h.night, h.settled, h.hearthD)).toBe(0);
  });
  it('hears an open rift and a waking world boss by distance and side', () => {
    const { g } = setup();
    const h = newHearing();
    scanRealm(g, h, 0);
    expect(h.riftD).toBe(Infinity);
    expect(h.bossD).toBe(Infinity);
    Object.assign(g.s.rift, { active: true, x: g.p.x + 30, y: g.p.y + 40 });
    scanRealm(g, h, 0);
    expect(h.riftD).toBeCloseTo(50);
    expect(h.riftDx).toBeCloseTo(30);
    expect(rumbleGain(RIFT_RUMBLE, h.riftD)).toBeGreaterThan(0);
    expect(panToward(h.riftDx, h.riftD)).toBeGreaterThan(0); // to the east: the right
    const boss = spawnWorldBoss(g, Math.floor(g.now / 3000) + 1, g.now + 900);
    scanRealm(g, h, 0);
    expect(h.bossD).toBeCloseTo(Math.hypot(boss.x - g.p.x, boss.y - g.p.y));
  });
  it('counts the crowd near the player and hears those who walk', () => {
    const { g } = setup();
    const h = newHearing();
    const ags = g.s.agents.slice(0, 8);
    ags.forEach((a, i) => {
      a.online = true;
      a.x = g.p.x + (i % 4) * 0.5 - 1;
      a.y = g.p.y + Math.floor(i / 4) * 0.5;
    });
    const far = g.s.agents[8];
    far.online = true;
    far.x = g.p.x + CROWD_R + 5;
    far.y = g.p.y;
    scanRealm(g, h, 0);
    expect(h.crowd).toBeCloseTo(8);
    expect(h.nearN).toBe(8);
    expect(h.near.slice(0, h.nearN)).not.toContain(far);
    for (let i = 1; i < h.nearN; i++) expect(h.nearD[i]).toBeGreaterThanOrEqual(h.nearD[i - 1]);
    expect(h.stepN).toBe(0);
    // three of them set off walking
    for (const a of ags.slice(0, 3)) (g.sim as any).runtime(a).path = [[Math.floor(a.x) + 3, Math.floor(a.y)]];
    scanRealm(g, h, 0);
    expect(h.stepN).toBe(3);
    // the whole realm online at the player's feet: the lists stay capped
    for (const a of g.s.agents) Object.assign(a, { online: true, x: g.p.x, y: g.p.y });
    scanRealm(g, h, 0);
    expect(h.nearN).toBe(h.near.length);
    expect(crowdGain(h.crowd)).toBe(1);
  });
  it('hears nothing of the surface below ground', () => {
    const { g } = setup();
    Object.assign(g.s.rift, { active: true, x: g.p.x + 5, y: g.p.y });
    for (const a of g.s.agents.slice(0, 5)) Object.assign(a, { online: true, x: g.p.x, y: g.p.y });
    g.delve = {} as any;
    const h = newHearing();
    scanRealm(g, h, 1);
    expect(h.delve).toBe(true);
    expect(h.riftD).toBe(Infinity);
    expect(h.crowd).toBe(0);
    expect(h.nearN).toBe(0);
    expect(h.settled).toBe(false);
  });
});

// ------------------------------------------------------------------ the voices

describe('realm sound: voices (stubbed AudioContext)', () => {
  it('is silent and builds nothing without sound, or with the ambience setting off', () => {
    const r = new RealmSound();
    const h = quiet();
    h.riftD = 10;
    expect(() => r.update(0.016, h, null)).not.toThrow();
    expect(() => r.chat('X', 'hi', h, null)).not.toThrow();
    expect(() => r.hearSlams([], h, null)).not.toThrow();
    const { ctx, out } = fakeOut();
    const made = ctx.made.gain;
    r.enabled = false;
    r.update(0.016, h, out);
    expect(ctx.made.gain).toBe(made);
    expect(ctx.made.osc).toBe(0);
  });
  it('sets each layer from the hearing: rumbles by distance, the crowd by its size', () => {
    const r = new RealmSound();
    const { out } = fakeOut();
    const h = quiet();
    h.riftD = 40;
    h.riftDx = -40;
    h.bossD = 20;
    h.crowd = 8;
    r.update(0.016, h, out);
    const lv = r.levels();
    expect(lv.out).toBe(1);
    expect(lv.rift).toBeCloseTo(rumbleGain(RIFT_RUMBLE, 40));
    expect(lv.boss).toBeCloseTo(rumbleGain(BOSS_RUMBLE, 20));
    expect(lv.crowd).toBeCloseTo(CROWD_LEVEL * crowdGain(8));
    expect(lv.lute).toBe(0);
    // they leave: everything fades to nothing
    Object.assign(h, { riftD: Infinity, bossD: Infinity, crowd: 1 });
    r.update(0.016, h, out);
    expect(r.levels()).toMatchObject({ rift: 0, boss: 0, crowd: 0 });
  });
  it('plays the lute at night by the hearth, within its voice cap, and stops by day or when hidden', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    const h = quiet();
    Object.assign(h, { night: 1, settled: true, hearthD: 2, hearthDx: 1 });
    for (let i = 0; i < 600; i++) {
      ctx.currentTime += 0.05;
      r.update(0.05, h, out);
      expect(r.busyNotes()).toBeLessThanOrEqual(VOICE_CAPS.notes);
    }
    const played = r.played.notes;
    expect(played).toBeGreaterThan(20);
    expect(r.levels().lute).toBeCloseTo(LUTE.level);
    // day breaks
    h.night = 0;
    for (let i = 0; i < 100; i++) (ctx.currentTime += 0.05), r.update(0.05, h, out);
    expect(r.played.notes).toBe(played);
    expect(r.levels().lute).toBe(0);
    // night again, but the tab is hidden
    h.night = 1;
    r.setHidden(true, out);
    for (let i = 0; i < 100; i++) (ctx.currentTime += 0.05), r.update(0.05, h, out);
    expect(r.played.notes).toBe(played);
    expect(r.levels().out).toBe(0);
  });
  it('murmurs when a near adventurer speaks, capped, and not for strangers far away', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    const h = quiet();
    const a = { name: 'Cyra', x: 53, y: 50 } as any;
    h.near[0] = a;
    h.nearD[0] = 3;
    h.nearN = 1;
    r.update(0.016, h, out);
    for (let i = 0; i < 10; i++) r.chat('Cyra', 'Anyone selling ore?', h, out);
    expect(r.played.murmurs).toBe(VOICE_CAPS.murmurs);
    r.chat('Nobody', 'hello', h, out);
    expect(r.played.murmurs).toBe(VOICE_CAPS.murmurs);
    ctx.currentTime += 3;
    r.chat('Cyra', 'Thanks!', h, out);
    expect(r.played.murmurs).toBe(VOICE_CAPS.murmurs + 1);
    // the ambience setting off: no more voices
    r.enabled = false;
    ctx.currentTime += 3;
    r.chat('Cyra', 'Hm.', h, out);
    expect(r.played.murmurs).toBe(VOICE_CAPS.murmurs + 1);
  });
  it('booms once per landed slam, near or far, never twice for the same one', () => {
    const r = new RealmSound();
    const { ctx, out } = fakeOut();
    const h = quiet();
    r.update(0.016, h, out);
    const slam = (x: number, at: number, hit = true) => ({ kind: 'slam', name: 'Slam', x, y: 50, r: 2, start: at - 2, at, dmg: 1, color: '#fff', hit }) as any;
    const tele = [slam(60, 1), slam(150, 2), slam(55, 3, false)];
    r.hearSlams(tele, h, out);
    r.hearSlams(tele, h, out);
    expect(r.played.booms).toBe(2);
    tele[2].hit = true;
    tele.push(slam(400, 4)); // too far to hear
    ctx.currentTime += 2;
    r.hearSlams(tele, h, out);
    expect(r.played.booms).toBe(3);
  });
  it('caps the footsteps of a crowd', () => {
    const r = new RealmSound();
    const { out } = fakeOut();
    const h = quiet();
    r.update(0.016, h, out);
    for (let i = 0; i < 12; i++) (r as any).step(out, 'stone', 1, 2);
    expect(r.played.steps).toBe(VOICE_CAPS.steps);
  });
});

// ------------------------------------------------------------------ the Sound toggle mutes what is already playing

describe('sound toggle', () => {
  const w = globalThis as any;
  afterEach(() => {
    delete w.window;
  });
  it('the master gain follows the volume, and is silent while sound is off', () => {
    w.window = { AudioContext: FakeCtx };
    const s = new Sfx();
    s.unlock();
    const master = (s as any).master as { gain: FakeParam };
    expect(master.gain.value).toBeCloseTo(0.6);
    expect(s.output).not.toBeNull();
    s.enabled = false;
    expect(master.gain.value).toBe(0);
    expect(s.output).toBeNull();
    s.setVolume(0.3);
    expect(master.gain.value).toBe(0);
    s.enabled = true;
    expect(master.gain.value).toBeCloseTo(0.3);
    s.setVolume(0);
    expect(master.gain.value).toBe(0);
  });
});
