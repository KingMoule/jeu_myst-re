import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION, Sfx, Throttle, sfx, versionNotice } from '../src/audio/sfx';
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

  it('what is made by the dozen never sounds twice alike, and a harvest says when it was told', () => {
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
      expect(s.reaped).toBe(-9);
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
