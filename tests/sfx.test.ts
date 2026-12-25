import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION, honourOf, Sfx, Throttle, sfx, versionNotice } from '../src/audio/sfx';
import { MAX_LEVEL } from '../src/data/skills';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';

describe('sfx', () => {
  it('is a safe no-op without an AudioContext', () => {
    expect(sfx.supported).toBe(false);
    expect(() => sfx.unlock()).not.toThrow();
    for (const k of ['hit', 'crit', 'hurt', 'kill', 'levelup', 'loot', 'gather', 'craft', 'coin', 'rift', 'click', 'death'] as const)
      expect(sfx.play(k, 3)).toBe(false);
    sfx.setVolume(2);
    expect(sfx.volume).toBe(1);
  });

  it('a browser that refuses to start the sound leaves no unhandled rejection, and is asked again', async () => {
    const lost: unknown[] = [];
    const note = (e: unknown) => lost.push(e);
    process.on('unhandledRejection', note);
    const resume = vi.fn(() => Promise.reject(new Error('refused')));
    vi.stubGlobal('window', {
      AudioContext: class {
        state = 'suspended';
        destination = {};
        createGain = () => ({ gain: { value: 0 }, connect() {} });
        resume = resume;
      },
    });
    try {
      const s = new Sfx();
      s.unlock();
      s.unlock();
      await new Promise((f) => setTimeout(f, 20));
      expect(resume).toHaveBeenCalledTimes(2);
      expect(lost).toEqual([]);
      expect(s.output).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      process.off('unhandledRejection', note);
    }
  });

  it('keeps the kiln silent when muted', () => {
    let voices = 0;
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = () => ({ connect: (to: unknown) => to, start() {}, stop() {}, gain: param(), frequency: param(), Q: param() });
    const voice = () => (voices++, node());
    class FakeContext {
      state = 'running';
      currentTime = 0;
      sampleRate = 8000;
      destination = {};
      createGain = node;
      createBiquadFilter = node;
      createOscillator = voice;
      createBufferSource = voice;
      createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
    }
    vi.stubGlobal('window', { AudioContext: FakeContext });
    try {
      const s = new Sfx();
      s.unlock();
      s.enabled = false;
      expect(s.play('kilnlog')).toBe(false);
      expect(s.play('kilnring')).toBe(false);
      expect(s.kilnFire(150)).toBe(false);
      expect(voices).toBe(0);
      s.enabled = true;
      expect(s.play('kilnring')).toBe(true);
      expect(voices).toBe(2);
      expect(s.play('kilnlog')).toBe(true);
      expect(s.kilnFire(150)).toBe(true);
      expect(voices).toBe(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  /** Runs `f` with an engine on a context that only notes the pitch each oscillator starts at, and its kind. */
  function noted(f: (s: Sfx, o: { pitches: number[]; types: string[]; at: (t: number) => void }) => void) {
    const pitches: number[] = [];
    const types: string[] = [];
    let now = 1;
    const param = (note?: number[]) => ({ value: 0, setValueAtTime: (v: number) => void note?.push(v), exponentialRampToValueAtTime() {} });
    const node = (o?: number[]) => ({ connect: (to: unknown) => to, start() {}, stop() {}, gain: param(), frequency: param(o), Q: param(), set type(k: string) { if (o) types.push(k); } });
    class FakeContext {
      state = 'running';
      sampleRate = 8000;
      destination = {};
      get currentTime() {
        return now;
      }
      createGain = () => node();
      createBiquadFilter = () => node();
      createOscillator = () => node(pitches);
      createBufferSource = () => node();
      createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
    }
    vi.stubGlobal('window', { AudioContext: FakeContext });
    try {
      const s = new Sfx();
      s.unlock();
      f(s, { pitches, types, at: (t) => (now = t) });
    } finally {
      vi.unstubAllGlobals();
    }
  }

  it('money clinks down and out of step: no chime, no rising pair, wherever it is told', () => {
    noted((s, o) => {
      for (let i = 0; i < 60; i++) {
        o.at(10 + i);
        o.pitches.length = o.types.length = 0;
        expect(s.play('coin')).toBe(true);
        expect(o.pitches).toHaveLength(6);
        const clinks = [o.pitches[0], o.pitches[2], o.pitches[4]];
        for (let k = 1; k < 3; k++) expect(clinks[k] / clinks[k - 1]).toBeLessThan(0.91);
        expect(o.types).not.toContain('square');
      }
      for (const [i, k] of (['questClaim', 'bounty'] as const).entries()) {
        o.at(100 + i);
        o.types.length = 0;
        expect(s.play(k)).toBe(true);
        expect(o.types).not.toContain('square');
      }
    });
  });
  it('a level weighs more than a small honour, a tenth level more than both, and the heavier is never lost', () => {
    expect([1, 9, 10, 11, 25, 60, MAX_LEVEL].map(honourOf)).toEqual(['level', 'level', 'great', 'level', 'level', 'great', 'great']);
    noted((s, o) => {
      const told = (t: number, arg?: string) => {
        o.at(t);
        o.pitches.length = 0;
        return s.play('levelup', arg) ? o.pitches.length : 0;
      };
      const [small, level, great] = [told(10), told(20, 'level'), told(30, 'great')];
      expect(small).toBeGreaterThan(0);
      expect(level).toBeGreaterThan(small);
      expect(great).toBeGreaterThan(level);
      expect([told(40), told(40.1, 'level'), told(40.2, 'great')]).toEqual([small, level, great]);
      expect([told(40.3), told(40.4, 'level')]).toEqual([0, 0]);
      expect(told(41)).toBe(small);
    });
  });
  it('a blow sounds by its weapon, and by none when none is said', () => {
    // (the same chances for each: what differs is the weapon)
    const chance = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const of = [undefined, 'sword', 'axe', 'bow', 'staff', 'fist'].map((arm) => {
        let what = '';
        noted((s, o) => (expect(s.play('hit', arm)).toBe(true), (what = o.pitches.join())));
        return what;
      });
      expect(of.every(Boolean)).toBe(true);
      expect(new Set(of).size).toBe(6);
    } finally {
      chance.mockRestore();
    }
  });

  it('what is made by the dozen never sounds twice alike, and a harvest or a finished piece says when it was told', () => {
    const pitches: number[] = [];
    const param = (note?: number[]) => ({ value: 0, setValueAtTime: (v: number) => void note?.push(v), exponentialRampToValueAtTime() {} });
    const node = (f?: number[]) => ({ connect: (to: unknown) => to, start() {}, stop() {}, gain: param(), frequency: param(f), Q: param() });
    let now = 1;
    class FakeContext {
      state = 'running';
      sampleRate = 8000;
      destination = {};
      get currentTime() {
        return now;
      }
      createGain = () => node();
      createBiquadFilter = () => node();
      createOscillator = () => node(pitches);
      createBufferSource = () => node();
      createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
    }
    vi.stubGlobal('window', { AudioContext: FakeContext });
    try {
      const s = new Sfx();
      s.unlock();
      for (let i = 0; i < 40; i++, now++) expect(s.play('craft')).toBe(true);
      const first = pitches.filter((_, i) => i % 3 === 0);
      expect(first).toHaveLength(40);
      for (let i = 1; i < 40; i++) expect(Math.abs(first[i] - first[i - 1]) / 880).toBeGreaterThanOrEqual(0.0299);
      // (its three notes keep their steps)
      for (let i = 0; i < 120; i += 3) expect(pitches[i + 2] / pitches[i + 1]).toBeCloseTo(1.5, 6);
      // (a piece made is told as a harvest is: the strokes at the bench leave it room)
      expect(s.reaped).toBe(now - 1);
      s.play('gather', 'mining');
      expect(s.reaped).toBe(now);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throttles repeated sounds per key', () => {
    const th = new Throttle({ hit: 0.1 });
    expect(th.allow('hit', 0)).toBe(true);
    expect(th.allow('hit', 0.05)).toBe(false);
    expect(th.allow('coin', 0.05)).toBe(true);
    expect(th.allow('hit', 0.11)).toBe(true);
    expect(th.allow('hit', 0.15)).toBe(false);
  });

  it('game sfx events fire without listeners breaking anything', () => {
    const g = new Game(newGame('T'));
    const got: unknown[][] = [];
    g.on('sfx', (...a: unknown[]) => got.push(a));
    g.emit('sfx', 'hit');
    expect(got).toEqual([['hit']]);
  });
});

describe('version notice', () => {
  it('shows only when the stored version differs', () => {
    expect(versionNotice('1.0.0', '1.0.0')).toBeNull();
    expect(typeof versionNotice('0.9.0', '1.0.0')).toBe('string');
    expect(typeof versionNotice(undefined, '1.0.0')).toBe('string');
    expect(versionNotice(undefined, '1.0.0', true)).toBeNull();
  });

  it('has a build version and old saves load without lastVersion', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
    const old: any = JSON.parse(JSON.stringify(newGame('Old')));
    delete old.lastVersion;
    old.settings = { sound: true, showNames: true };
    const s = migrate(old);
    expect(s.lastVersion).toBeUndefined();
    expect(s.settings.volume ?? 0.6).toBe(0.6);
    expect(versionNotice(s.lastVersion, APP_VERSION)).not.toBeNull();
  });
});
