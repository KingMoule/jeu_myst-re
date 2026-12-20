import { describe, expect, it } from 'vitest';
import { BOUNTY_HEAR, bountyLevel, hookQuestCues, questCue } from '../src/audio/questcues';
import { Sfx, type SfxKind } from '../src/audio/sfx';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';

// a stub AudioContext: enough nodes for the synth, a clock the test moves, and a count of the oscillators started
class Param {
  value = 0;
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
  linearRampToValueAtTime() {}
}
class Node {
  frequency = new Param();
  gain = new Param();
  Q = new Param();
  type = '';
  buffer: unknown = null;
  connect(n: Node) {
    return n;
  }
  start() {}
  stop() {}
}
class Ctx {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = new Node();
  started = 0;
  createOscillator() {
    this.started++;
    return new Node();
  }
  createGain() {
    return new Node();
  }
  createBiquadFilter() {
    return new Node();
  }
  createBufferSource() {
    return new Node();
  }
  createBuffer(_c: number, len: number) {
    return { getChannelData: () => new Float32Array(len) };
  }
}
function liveSfx() {
  const s = new Sfx();
  const c = new Ctx();
  (s as any).ctx = c;
  (s as any).master = c.createGain();
  return { s, c };
}

const CUES: SfxKind[] = ['questFind', 'questStep', 'questReady', 'questClaim', 'questHint', 'bounty', 'bountyFar'];

describe('questbook cues', () => {
  it('maps each quest event to its cue; ticks stay silent', () => {
    expect(questCue('accept')).toBe('questFind');
    expect(questCue('step')).toBe('questStep');
    expect(questCue('ready')).toBe('questReady');
    expect(questCue('claim')).toBe('questClaim');
    expect(questCue('nudge')).toBe('questHint');
    expect(questCue('tick')).toBeNull();
    expect(questCue('abandon')).toBeNull();
  });

  it('game events trigger their cue through the hook', () => {
    const g = new Game(newGame('T'));
    const got: [SfxKind, unknown][] = [];
    hookQuestCues(g, (k, a) => got.push([k, a]));
    for (const k of ['accept', 'tick', 'step', 'ready', 'claim', 'nudge']) g.emit('quest', k, 'q');
    g.emit('bounty', true, g.p.x, g.p.y);
    g.emit('bounty', false, g.p.x + 30, g.p.y);
    expect(got.map((x) => x[0])).toEqual(['questFind', 'questStep', 'questReady', 'questClaim', 'questHint', 'bounty', 'bountyFar']);
    expect(got[6][1]).toBeCloseTo(0.5, 5);
  });

  it("another's bounty bell is quieter far off, never silent", () => {
    expect(bountyLevel(0)).toBe(1);
    expect(bountyLevel(BOUNTY_HEAR / 2)).toBeCloseTo(0.5, 5);
    expect(bountyLevel(BOUNTY_HEAR * 5)).toBe(0.15);
  });

  it('every cue plays once, then is rate-limited until its gap passes', () => {
    const { s, c } = liveSfx();
    for (const k of CUES) {
      const before = c.started;
      expect(s.play(k, 0.5)).toBe(true);
      expect(c.started).toBeGreaterThan(before);
      expect(s.play(k, 0.5)).toBe(false);
    }
    c.currentTime = 5;
    for (const k of CUES) expect(s.play(k, 0.5)).toBe(true);
  });

  it('nothing plays when muted or at volume 0', () => {
    const { s, c } = liveSfx();
    s.enabled = false;
    for (const k of CUES) expect(s.play(k)).toBe(false);
    s.enabled = true;
    s.setVolume(0);
    for (const k of CUES) expect(s.play(k)).toBe(false);
    expect(c.started).toBe(0);
  });
});
