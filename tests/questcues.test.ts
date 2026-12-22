import { describe, expect, it } from 'vitest';
import { BOUNTY_HEAR, bountyLevel, hookQuestCues, questCue } from '../src/audio/questcues';
import { Sfx, type SfxKind } from '../src/audio/sfx';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { WEEK_ID } from '../src/game/notices';
import { BELL_QUEST } from '../src/game/questtalk';
import { BOUNTY_SLOT } from '../src/data/questboard';
import { bountySlot, bountyTarget } from '../src/game/questboard';
import { FORWARD_EVENTS } from '../src/game/realm/wire';

// a stub AudioContext: enough nodes for the synth, a clock the test moves, and a count of the voices (oscillators and noise) started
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
    this.started++;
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

const CUES: SfxKind[] = ['questFind', 'questStep', 'questReady', 'questClaim', 'questHint', 'questSolve', 'questSolveFar', 'questBell', 'bounty', 'bountyFar', 'pickup', 'rare', 'page'];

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

  it('the bell answers one riddle', () => {
    const heard = (kind: string, id: string) => {
      const got: SfxKind[] = [];
      const g = new Game(newGame('T'));
      hookQuestCues(g, (k) => got.push(k));
      g.emit('quest', kind, id);
      return got;
    };
    expect(BELL_QUEST).toBe('q_twice_lost');
    expect(heard('ready', 'q_twice_lost')).toEqual(['questReady', 'questBell']);
    expect(heard('ready', 'q_red_hour')).toEqual(['questReady']);
    expect(heard('ready', WEEK_ID)).toEqual(['questSolve']);
    for (const k of ['accept', 'claim']) expect(heard(k, 'q_twice_lost'), k).not.toContain('questBell');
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
    c.currentTime = 31;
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

  it('a real bounty kill emits bounty: the player\'s own, then an adventurer\'s far off; the server forwards it', () => {
    const g = new Game(newGame('Tester'));
    g.sim.catchUp(6 * 3600, { step: 600 });
    g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 5;
    g.update(0.05);
    const got: unknown[][] = [];
    g.on('bounty', (...a: unknown[]) => got.push(a));
    const mine = bountyTarget(g, 't1')!;
    g.hitMonster(mine, mine.hp + 1e6, 'player');
    expect(mine.dead).toBe(true);
    expect(got).toEqual([[true, mine.x, mine.y]]);
    const theirs = bountyTarget(g, 't2')!;
    const a = g.sim.agents.find((x) => x.online) ?? g.sim.agents[0];
    g.hitMonster(theirs, theirs.hp + 1e6, a.id);
    expect(got[1]).toEqual([false, theirs.x, theirs.y]);
    const cues: SfxKind[] = [];
    hookQuestCues(g, (k) => cues.push(k));
    g.emit('bounty', ...got[0]);
    g.emit('bounty', ...got[1]);
    expect(cues).toEqual(['bounty', 'bountyFar']);
    expect(FORWARD_EVENTS).toContain('bounty');
  });
});
