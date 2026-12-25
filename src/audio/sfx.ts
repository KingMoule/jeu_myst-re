/**
 * Tiny procedural sound effects (WebAudio synth, no audio files).
 * Every call is a safe no-op when there is no AudioContext (tests / node) or before the first user gesture.
 */

import type { Burn } from './kilncues';

export type SfxKind =
  | 'hit'
  | 'crit'
  | 'hurt'
  | 'kill'
  | 'levelup'
  | 'loot'
  | 'gather'
  | 'craft'
  | 'coin'
  | 'rift'
  | 'click'
  | 'drink'
  | 'death'
  // Kilncraft (game/kiln.ts): a log thrown on the fire, the ware ringing as it is drawn (ticket 1.6)
  | 'kilnlog'
  | 'kilnring'
  // its other acts and moments: a batch set on the fire or banked (arg 'bank'), cleared; the log burnt down, another may
  // be thrown; the ware rings, waiting to be drawn (arg: true-fired) (the last two: audio/kilncues.ts)
  | 'kilnset'
  | 'kilnclear'
  | 'kilnfall'
  | 'kilndone'
  // the Questbook (audio/questcues.ts): a quest taken, a step done, every step done, a reward claimed, a new hint,
  // a bounty the player claimed, and one an adventurer claimed elsewhere (quieter, arg = level 0..1)
  | 'questFind'
  | 'questStep'
  | 'questReady'
  | 'questClaim'
  | 'questHint'
  // the week's riddle solved: by the player, and by an adventurer (the realm's news: far quieter)
  | 'questSolve'
  | 'questSolveFar'
  // the Drowned Shrine's bell answers one riddle (questcues.ts BELL_QUEST), right after its questReady
  | 'questBell'
  | 'bounty'
  | 'bountyFar'
  // small finds (places, ruins, homestead, lore, outpost): an everyday pickup, a rarer find; the book's tab turned
  | 'pickup'
  | 'rare'
  | 'page'
  // the first lands (game/firstlands): the Knocking Stone rapped (arg: something full answers), a bowl washed, a root pulled
  | 'ring'
  | 'wash'
  | 'pull'
  // the Answering Reeds (game/wildplaces/reeds.ts): notes of three cut reeds, in order (arg: '0' the lowest .. '2', one a digit, '-' a rest)
  | 'reed';

/** Minimum seconds between two plays of the same sound key. */
const GAP: Record<SfxKind, number> = {
  hit: 0.07,
  crit: 0.07,
  hurt: 0.12,
  kill: 0.08,
  levelup: 0.5,
  loot: 0.09,
  gather: 0.1,
  craft: 0.15,
  coin: 0.12,
  rift: 2,
  click: 0.05,
  drink: 0.3,
  death: 1,
  kilnlog: 0.2,
  kilnring: 0.5,
  kilnset: 0.4,
  kilnclear: 0.4,
  kilnfall: 0.5,
  kilndone: 1,
  questFind: 0.4,
  questStep: 0.4,
  questReady: 1,
  questClaim: 0.6,
  questHint: 2,
  questSolve: 3,
  questSolveFar: 30,
  questBell: 3,
  bounty: 1.5,
  bountyFar: 4,
  pickup: 0.12,
  rare: 0.6,
  page: 0.08,
  ring: 0.5,
  wash: 0.4,
  pull: 0.2,
  reed: 0.15,
};

/** What `levelup` is told for: a small honour (nothing said), a level, a great one. The heavier is never lost behind the lighter. */
export type Honour = 'level' | 'great';
const honourRank = (arg: unknown): number => (arg === 'great' ? 2 : arg === 'level' ? 1 : 0);
/** A level reached: every tenth is a great one. */
export const honourOf = (level: number): Honour => (level > 0 && level % 10 === 0 ? 'great' : 'level');

/** Is `k` a sound of the engine's (the game asks for them by name: `Game.emit('sfx', kind)`)? */
export const isSfxKind = (k: string): k is SfxKind => Object.hasOwn(GAP, k);
export const SFX_KINDS = Object.keys(GAP) as SfxKind[];

/** Pure throttle: remembers the last time each key fired. */
export class Throttle {
  private last = new Map<string, number>();
  constructor(private gaps: Record<string, number> = GAP) {}
  /** true if `key` may fire at time `t` (seconds); records it when allowed. */
  allow(key: string, t: number, gap = this.gaps[key] ?? 0.05): boolean {
    const prev = this.last.get(key);
    if (prev !== undefined && t - prev < gap) return false;
    this.last.set(key, t);
    return true;
  }
}

type Ctx = AudioContext;

/** The three reeds, lowest first (Hz); the seconds from one note of a call to the next, and the most it plays. */
const REED_HZ = [233, 311, 349];
export const REED_STEP = 0.5;
const REED_LONGEST = 8;

/** Loudness of the note in the Kiln's fire while it is in the colour. */
const KILN_NOTE = 0.035;

/** What tells the player of their own fight: others' blows wait a moment for it (`Sfx.own`, fieldsound.ts). */
const OWN: ReadonlySet<SfxKind> = new Set(['hit', 'crit', 'hurt', 'kill', 'death']);
/** The player's own blow in the thickest din, over what it is in the quiet: up to 4 dB. */
const DIN_LIFT = 0.6;
/** Two plays of one cue in a row differ by this share of their pitch at least. */
export const APART = 0.03;
/** The next play's turn of pitch, 0.92 to 1.08, never within APART of the last. */
export function turn(last: number, rand: () => number = Math.random): number {
  const j = 0.92 + 0.16 * rand();
  if (Math.abs(j - last) >= APART) return j;
  return j > 1 ? j - 2 * APART : j + 2 * APART;
}

export class Sfx {
  volume = 0.6;
  private on = true;
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private throttle = new Throttle();
  /** The context's time of the last cue of the player's own fight. */
  own = -9;
  /** And of their last harvest or finished piece: the strokes of their tool leave it room. */
  reaped = -9;
  private last = 1;
  /** The weight of the last `levelup`. */
  private honour = 0;
  /** How much there is about the player to drown their own blows, 0 to 1 (field.ts `dinOf`): they are lifted over it. */
  din = 0;

  /**
   * The Sound toggle. Off silences the master gain too, so the voices that keep playing (the ambience's bed, the
   * realm's rumbles and murmurs, a lute note already scheduled) are muted at once, not only the new sounds.
   */
  get enabled(): boolean {
    return this.on;
  }
  set enabled(v: boolean) {
    if (v === this.on) return;
    this.on = v;
    this.applyGain();
  }

  /** What the master gain should be: the volume, or nothing while the Sound toggle is off. */
  get masterGain(): number {
    return this.on ? this.volume : 0;
  }

  private applyGain() {
    if (this.master) this.master.gain.value = this.masterGain;
  }

  /** Is WebAudio available at all in this environment? */
  get supported(): boolean {
    return typeof window !== 'undefined' && !!((window as any).AudioContext || (window as any).webkitAudioContext);
  }

  /** Create / resume the context. Call from a user gesture. */
  unlock() {
    if (!this.supported) return;
    try {
      if (!this.ctx) {
        const C = (window as any).AudioContext || (window as any).webkitAudioContext;
        this.ctx = new C() as Ctx;
        this.master = this.ctx.createGain();
        this.master.gain.value = this.masterGain;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {}); // (refused: the next gesture asks again)
    } catch {
      this.ctx = null;
    }
  }

  /** The running context and the master gain (other voices, like the ambience, play through it), else null. */
  get output(): { ctx: AudioContext; master: GainNode } | null {
    if (!this.enabled || !this.ctx || !this.master || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, master: this.master };
  }

  private sleepTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * A hidden tab: once the voices have faded (the ambience and the realm fade out on their own), the context is
   * suspended so the audio thread rests; it resumes when the tab is shown again (a later gesture resumes it too).
   */
  setHidden(hidden: boolean) {
    const c = this.ctx;
    if (!c) return;
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    if (hidden)
      this.sleepTimer = setTimeout(() => {
        this.sleepTimer = null;
        if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {});
      }, 1500);
    else if (c.state === 'suspended') void c.resume().catch(() => {});
  }

  setVolume(v: number) {
    const vol = Math.max(0, Math.min(1, v));
    if (vol === this.volume) return;
    this.volume = vol;
    this.applyGain();
  }

  /** Play a sound. `arg` = rarity for loot, gathering skill for gather, the weapon for hit and crit, `Honour` for levelup. Returns true if it was scheduled. */
  play(kind: SfxKind, arg?: string | number | boolean): boolean {
    if (!this.enabled || this.volume <= 0 || !this.ctx || !this.master || this.ctx.state !== 'running') return false;
    // (a server of a later version may ask for a sound this page does not have yet)
    if (!isSfxKind(kind)) return false;
    const t = this.ctx.currentTime;
    const honour = kind === 'levelup' ? honourRank(arg) : 0;
    if (!this.throttle.allow(kind, t, honour > this.honour ? 0 : undefined)) return false;
    if (kind === 'levelup') this.honour = honour;
    if (OWN.has(kind)) this.own = t;
    if (kind === 'gather' || kind === 'craft') this.reaped = t;
    try {
      this.synth(kind, arg, t);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Ticket 1.6. One soft breath of the player's fire, by its heat in thirds of a degree (kilnfire.ts), asked for once a
   * second by the open Kiln window (ui/kiln.ts). True if it was scheduled; silent under the same conditions as `play`.
   * `burn`: what the ware makes of it (kilncues.ts): a low note in the breath while the fire is in the colour, level,
   * falling a fourth or rising a fourth; dry spits when it is too hot; the breath alone when too cold, or not told.
   */
  kilnFire(heat: number, burn?: Burn): boolean {
    if (!this.enabled || this.volume <= 0 || !this.ctx || !this.master || this.ctx.state !== 'running') return false;
    try {
      const t = this.ctx.currentTime;
      this.noise(t, 0.9, 0.05, 'lowpass', 200 + 3 * heat);
      if (burn === 'steady' || burn === 'sinking' || burn === 'climbing')
        this.tone('triangle', 220, burn === 'sinking' ? 165 : burn === 'climbing' ? 294 : 220, t, 0.95, KILN_NOTE, 0.3);
      else if (burn === 'high') for (const at of [0.08, 0.31, 0.42]) this.noise(t + at + 0.06 * Math.random(), 0.03, 0.05, 'highpass', 2600);
      return true;
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------ voices
  private tone(type: OscillatorType, f0: number, f1: number, at: number, dur: number, vol: number, attack = 0.005) {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.master!);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private noise(at: number, dur: number, vol: number, filter: BiquadFilterType, freq: number, q = 1) {
    const c = this.ctx!;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = 0; // (a source may start one sample before its envelope: at full gain, a click)
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(at);
  }

  /**
   * The player's own blow, by the weapon in their hand: always a thud that falls, and over it what the weapon is made of.
   * No weapon said: the thud and a slap. `u`: how hard.
   */
  private blow(weapon: unknown, t: number, j: number, k: number, long: number, u: number) {
    const n = j * j;
    if (weapon === 'sword') {
      // a keen edge, and the steel a moment after
      this.noise(t, 0.055 * long, 0.27 * k * u, 'bandpass', 2700 * n, 1.4);
      this.tone('triangle', 240 * j, 120 * j, t, 0.075 * long, 0.15 * u);
      this.tone('sine', 1370 * j, 1350 * j, t + 0.008, 0.14 * long, 0.035 * k * u, 0.003);
    } else if (weapon === 'axe') {
      // weight: lower, longer
      this.noise(t, 0.09 * long, 0.4 * k * u, 'bandpass', 1050 * n, 1);
      this.tone('triangle', 165 * j, 72 * j, t, 0.13 * long, 0.22 * u);
    } else if (weapon === 'bow') {
      // the head strikes, the shaft trembles
      this.noise(t, 0.035 * long, 0.33 * k * u, 'bandpass', 2100 * n, 1.6);
      this.tone('triangle', 330 * j, 250 * j, t, 0.05, 0.14 * u, 0.002);
      this.tone('triangle', 196 * j, 188 * j, t + 0.02, 0.17 * long, 0.08 * k * u);
    } else if (weapon === 'staff') {
      // a hollow gust, and a note that sinks in it
      this.noise(t, 0.12 * long, 0.32 * k * u, 'bandpass', 820 * n, 2);
      this.tone('sine', 610 * j, 350 * j, t, 0.14 * long, 0.075 * u, 0.01);
      this.tone('triangle', 200 * j, 110 * j, t, 0.08, 0.1 * u);
    } else if (weapon === 'fist') {
      // knuckles: dull and short
      this.noise(t, 0.055 * long, 0.48 * k * u, 'bandpass', 760 * n, 0.8);
      this.tone('triangle', 185 * j, 95 * j, t, 0.09 * long, 0.2 * u);
    } else {
      this.noise(t, 0.07 * long, 0.25 * k * u, 'bandpass', 1800 * n, 1.2);
      this.tone('triangle', 220 * j, 110 * j, t, 0.08 * long, (0.19 - 0.05 * k) * u);
    }
  }

  /**
   * Money: a few small worn pieces settle in a cloth purse. A breath of cloth, then three dull clinks, each lower and
   * softer than the one before, never evenly spaced; each is two tones that do not agree, gone in a twentieth of a second,
   * so no note and no tune is left.
   */
  private purse(t: number, u: number) {
    this.noise(t, 0.09, 0.12 * u, 'bandpass', 900 + 250 * Math.random(), 0.8);
    let at = t + 0.012;
    let f = 2150 + 300 * Math.random();
    for (let i = 0; i < 3; i++) {
      const v = u * (1 - 0.27 * i) * (0.8 + 0.2 * Math.random());
      this.tone('triangle', f, f * 0.985, at, 0.045, 0.078 * v, 0.002);
      this.tone('sine', f * 1.57, f * 1.55, at, 0.03, 0.047 * v, 0.002);
      at += 0.035 + 0.045 * Math.random();
      f *= 0.78 + 0.12 * Math.random();
    }
  }

  private synth(kind: SfxKind, arg: unknown, t: number) {
    const jit = 1 + (Math.random() - 0.5) * 0.08;
    // (what is heard hundreds of times an hour never comes twice alike: its pitch, its weight, its length)
    const j = (this.last = turn(this.last));
    const k = 0.78 + 0.26 * Math.random();
    const long = 0.85 + 0.35 * Math.random();
    switch (kind) {
      case 'hit':
        this.blow(arg, t, j, k, long, 1 + DIN_LIFT * this.din);
        break;
      case 'crit':
        if (arg) this.blow(arg, t, j, k, long, 0.6 * (1 + 0.5 * DIN_LIFT * this.din));
        this.noise(t, 0.1 * long, 0.3 * k * (1 + 0.5 * DIN_LIFT * this.din), 'bandpass', 2600 * j, 1.5);
        this.tone('square', 440 * j, 160 * j, t, 0.12, 0.12 * (1 + 0.5 * DIN_LIFT * this.din));
        break;
      case 'hurt':
        this.tone('sawtooth', 180 * j, 70 * j, t, 0.16 * long, 0.18 * k * (1 + 0.6 * DIN_LIFT * this.din));
        this.noise(t, 0.08, 0.15, 'lowpass', 700);
        break;
      case 'kill':
        this.tone('square', 300 * j, 60, t, 0.25 * long, 0.12 * k);
        this.noise(t + 0.02, 0.2, 0.15, 'lowpass', 1200 * j);
        break;
      case 'death':
        this.tone('sawtooth', 220, 40, t, 1.1, 0.18, 0.02);
        this.tone('sine', 110, 30, t + 0.1, 1.2, 0.2, 0.05);
        break;
      case 'levelup': {
        if (!honourRank(arg)) {
          // a small honour: the first step and the third of what a level sounds, half as loud, and it is said
          this.tone('triangle', 523.25, 523.25, t, 0.2, 0.08);
          this.tone('triangle', 783.99, 783.99, t + 0.1, 0.32, 0.075);
          break;
        }
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => this.tone('triangle', f, f, t + i * 0.08, 0.28, 0.16));
        this.tone('sine', 1567.98, 1567.98, t + 0.32, 0.5, 0.08);
        if (arg !== 'great') break;
        // a great one: the ground swells under the same four steps, their chord stays, and a last high note is let fall
        this.tone('triangle', 130.81, 130.81, t, 1.5, 0.09, 0.12);
        this.tone('triangle', 261.63, 261.63, t + 0.08, 1.5, 0.06, 0.1);
        for (const [f, v] of [[523.25, 0.045], [783.99, 0.045], [1046.5, 0.05]]) this.tone('sine', f, f, t + 0.36, 1.7, v, 0.05);
        this.tone('sine', 1318.51, 1318.51, t + 0.8, 1.2, 0.045, 0.02);
        break;
      }
      case 'loot': {
        const r = Math.max(0, Math.min(5, Number(arg) || 0));
        if (r === 0) {
          this.tone('triangle', 660 * jit, 660 * jit, t, 0.07, 0.08);
          break;
        }
        // higher rarity: brighter, more notes, longer tail
        const base = 520 + r * 90;
        const steps = [1, 1.25, 1.5, 2, 2.5, 3].slice(0, 1 + r);
        steps.forEach((m, i) => this.tone(r >= 3 ? 'sine' : 'triangle', base * m, base * m, t + i * 0.06, 0.15 + r * 0.12, 0.08 + r * 0.015));
        if (r >= 4) this.tone('sine', base * 4, base * 4, t + steps.length * 0.06, 0.9, 0.05, 0.05);
        break;
      }
      case 'gather':
        if (arg === 'mining') {
          this.tone('square', 1400 * j, 900, t, 0.06 * long, 0.08 * k);
          this.noise(t, 0.05 * long, 0.18 * k, 'highpass', 3000);
        } else if (arg === 'herbalism') {
          this.noise(t, 0.14 * long, 0.14 * k, 'highpass', 2200 * j);
          this.tone('sine', 520 * j, 780, t + 0.02, 0.08, 0.05);
        } else if (arg === 'fishing') {
          this.noise(t, 0.18 * long, 0.12 * k, 'lowpass', 900);
          this.tone('sine', 380 * j, 640, t, 0.12, 0.08);
        } else {
          // a trunk gives: the blade's crack, then the wood's low answer
          this.noise(t, 0.05 * long, 0.2 * k, 'bandpass', 1300 * j, 1.4);
          this.noise(t, 0.1 * long, 0.34 * k, 'bandpass', 600 * j, 2);
          this.tone('triangle', 230 * j, 120 * j, t, 0.12 * long, 0.17 * k);
        }
        break;
      case 'craft':
        // (made by the dozen: the three notes keep their steps, all the rest moves a little)
        this.tone('square', 880 * j, 880 * j, t, 0.05, 0.065 * k);
        this.tone('triangle', 660 * j, 660 * j, t + 0.06, 0.12 * long, 0.1 * k);
        this.tone('triangle', 990 * j, 990 * j, t + 0.12, 0.2 * long, 0.08 * k);
        break;
      case 'coin':
        this.purse(t, 1);
        break;
      case 'rift':
        this.tone('sawtooth', 48, 70, t, 2.2, 0.16, 0.9);
        this.tone('sine', 97, 62, t, 2.4, 0.2, 1.1);
        this.noise(t + 0.3, 1.6, 0.06, 'lowpass', 300);
        break;
      case 'click':
        this.tone('square', 900, 700, t, 0.03, 0.04);
        break;
      case 'drink':
        // three rising bubbles
        for (let i = 0; i < 3; i++) this.tone('sine', (300 + i * 140) * jit, (520 + i * 180) * jit, t + i * 0.07, 0.07, 0.07);
        break;
      // ---- Kilncraft
      case 'kilnlog':
        // the log's thud
        this.tone('sine', 95, 50, t, 0.16, 0.3);
        this.noise(t, 0.1, 0.15, 'lowpass', 500);
        break;
      case 'kilnring':
        // the ware rings
        this.tone('sine', 880, 880, t, 1.1, 0.16);
        this.tone('sine', 1318, 1318, t, 1.1, 0.16);
        break;
      case 'kilnset':
        // the raw ware set down on its boards, three soft clacks of clay; then the fire takes, or (banked) ash is drawn over it
        [0, 0.14, 0.26].forEach((at, i) => {
          const f = (430 + 45 * i) * jit;
          this.tone('triangle', f, f * 0.93, t + at, 0.07, 0.09, 0.003);
          this.noise(t + at, 0.04, 0.05, 'bandpass', 1150 * jit, 1.4);
        });
        if (arg === 'bank') for (const at of [0.44, 0.74]) this.noise(t + at, 0.24, 0.09, 'bandpass', 780 * jit, 0.8);
        else this.tone('sine', 90, 150, t + 0.4, 0.5, 0.08, 0.2), this.noise(t + 0.42, 0.6, 0.09, 'lowpass', 620);
        break;
      case 'kilnclear':
        // the fire raked out, the clay lifted off: a scrape, two clacks that step down
        this.noise(t, 0.32, 0.09, 'bandpass', 1050 * jit, 0.9);
        this.tone('triangle', 500 * jit, 470 * jit, t + 0.28, 0.07, 0.08, 0.003);
        this.tone('triangle', 400 * jit, 372 * jit, t + 0.41, 0.08, 0.08, 0.003);
        break;
      case 'kilnfall':
        // the log has burnt through and drops into the embers: a small soft fall, two ticks of ash
        this.tone('sine', 165 * jit, 88, t, 0.15, 0.11, 0.004);
        this.noise(t + 0.02, 0.22, 0.07, 'bandpass', 1250 * jit, 0.8);
        for (const at of [0.17, 0.27]) this.noise(t + at, 0.025, 0.035, 'highpass', 2600);
        break;
      case 'kilndone':
        // the ware rings by itself in the fire, half as loud as when it is drawn: one note, and its fifth above when true-fired
        this.tone('sine', 880, 880, t, 0.9, 0.06, 0.008);
        if (arg) this.tone('sine', 1318, 1318, t + 0.16, 1.0, 0.055, 0.008);
        break;
      // ---- the Questbook: soft, short, below the combat and levelup cues (peaks 0.03-0.09)
      case 'questFind':
        // a page turned, then a rising fourth (D5 -> G5... A5): something to do
        this.noise(t, 0.09, 0.05, 'bandpass', 2400 * jit, 0.8);
        this.tone('triangle', 587.33, 587.33, t + 0.03, 0.14, 0.07);
        this.tone('triangle', 880, 880, t + 0.1, 0.22, 0.06);
        break;
      case 'questStep':
        // one quill tick and a small bell (G5 with its fifth above)
        this.noise(t, 0.03, 0.04, 'highpass', 3200);
        this.tone('sine', 783.99 * jit, 783.99 * jit, t, 0.18, 0.07);
        this.tone('sine', 1174.66 * jit, 1174.66 * jit, t + 0.05, 0.25, 0.04);
        break;
      case 'questReady':
        // a slow C major arpeggio, half a level's loudness: done, come and claim
        [523.25, 659.25, 783.99].forEach((f, i) => this.tone('sine', f, f, t + i * 0.09, 0.36, 0.075, 0.01));
        break;
      case 'questClaim':
        // a warm open fifth (G4 + D5) and the purse, softly
        this.tone('triangle', 392, 392, t, 0.55, 0.065, 0.012);
        this.tone('triangle', 587.33, 587.33, t, 0.55, 0.055, 0.012);
        this.purse(t + 0.1, 0.65);
        break;
      case 'questHint':
        // a questioning lift (E5 bending up to F5, then A5), very soft
        this.noise(t, 0.05, 0.035, 'highpass', 3000);
        this.tone('sine', 659.25, 698.46, t, 0.16, 0.045);
        this.tone('sine', 880, 880, t + 0.12, 0.2, 0.035);
        break;
      case 'questSolve':
        // the hint's question answered: a latch gives, the hint's E5 F5 climb on by G5, and C6 lands on a warm C4 + G4
        this.noise(t, 0.04, 0.04, 'bandpass', 1300 * jit, 2);
        [659.25, 698.46, 783.99].forEach((f, i) => this.tone('sine', f, f, t + 0.06 + i * 0.11, 0.26, 0.06, 0.01));
        this.tone('sine', 1046.5, 1046.5, t + 0.42, 1.1, 0.065, 0.012);
        this.tone('triangle', 261.63, 261.63, t + 0.42, 1.2, 0.045, 0.04);
        this.tone('triangle', 392, 392, t + 0.42, 1.0, 0.03, 0.04);
        break;
      case 'questSolveFar':
        // word of it from elsewhere: only the answer's last two notes, an octave down, soft-edged
        this.tone('sine', 392, 392, t, 0.4, 0.022, 0.04);
        this.tone('sine', 523.25, 523.25, t + 0.18, 0.9, 0.026, 0.05);
        break;
      case 'questBell': {
        // two slow strokes of a small old bronze bell across a mile of water, once questReady (0.55 s) has died away.
        // G3, a fifth under the board's D4, no coin. Bronze: a low minor third (x1.19) and a stretched octave (x2.03) and
        // tenth (x2.61); two strike notes 1.1 Hz apart make it waver. Far off: soft edges, no clapper, little treble
        const f = 196;
        const gap = 2 + (Math.random() - 0.5) * 0.2;
        for (const [at, k] of [[t + 1, 1], [t + 1 + gap, 0.6]]) {
          this.tone('sine', f, f, at, 3.2, 0.022 * k, 0.03);
          this.tone('sine', f + 1.1, f + 1.1, at, 2.8, 0.011 * k, 0.03);
          this.tone('sine', f * 1.19, f * 1.19, at, 2.2, 0.01 * k, 0.04);
          this.tone('sine', f * 2.03, f * 2.03, at, 1.4, 0.011 * k, 0.025);
          this.tone('sine', f * 2.61, f * 2.61, at, 0.8, 0.006 * k, 0.02);
        }
        break;
      }
      case 'bounty':
        // the board's bell: D4 with an inharmonic partial (x2.76, bell-like), and the purse
        this.tone('sine', 293.66 * jit, 293.66 * jit, t, 1.0, 0.09);
        this.tone('sine', 810.5 * jit, 810.5 * jit, t, 0.45, 0.025);
        this.purse(t + 0.14, 0.65);
        break;
      case 'pickup':
        // a soft pluck: a short triangle blip that lifts a fifth, with a breath of cloth
        this.noise(t, 0.05, 0.04, 'bandpass', 1600 * jit, 0.9);
        this.tone('triangle', 440 * jit, 660 * jit, t, 0.09, 0.07);
        break;
      case 'rare':
        // a brighter find: a sine A5 then E6 shimmer and a long faint high octave (below the loot r>=3 cue)
        this.tone('sine', 880 * jit, 880 * jit, t, 0.3, 0.07);
        this.tone('sine', 1318.5 * jit, 1318.5 * jit, t + 0.07, 0.4, 0.06);
        this.tone('sine', 1760 * jit, 1760 * jit, t + 0.14, 0.7, 0.03, 0.04);
        break;
      case 'page':
        // a page turned: a short rising highpass rustle, no pitch
        this.noise(t, 0.07, 0.045, 'bandpass', 2800 * jit, 0.7);
        this.noise(t + 0.04, 0.05, 0.03, 'highpass', 4000 * jit);
        break;
      case 'ring': {
        // knuckles on a hollow stone; when something full lies near, the ground gives back a low note, twice, fainter
        this.noise(t, 0.03, 0.09, 'bandpass', 1500 * jit, 2);
        this.tone('triangle', 410 * jit, 330 * jit, t, 0.07, 0.1, 0.003);
        if (!arg) this.tone('sine', 150, 110, t + 0.02, 0.18, 0.09);
        else
          for (const [at, u] of [[0.02, 1], [0.42, 0.5], [0.8, 0.25]]) {
            this.tone('sine', 220 * jit, 219 * jit, t + at, 0.75, 0.09 * u, 0.008);
            this.tone('sine', 220 * 2.4 * jit, 220 * 2.38 * jit, t + at, 0.35, 0.03 * u, 0.006);
          }
        break;
      }
      case 'wash':
        // water turned round in a bowl, and what lay in the silt knocks on its side
        this.noise(t, 0.28, 0.1, 'bandpass', 820 * jit, 0.8);
        this.noise(t + 0.2, 0.3, 0.08, 'bandpass', 1150 * jit, 0.8);
        this.tone('sine', 480 * jit, 760 * jit, t + 0.12, 0.08, 0.04);
        this.tone('triangle', 1180 * jit, 1160 * jit, t + 0.46, 0.09, 0.06, 0.003);
        break;
      case 'pull':
        // leaves gathered in a fist, the root gives, earth falls back
        this.noise(t, 0.12, 0.08, 'bandpass', 2300 * jit, 0.8);
        this.tone('sine', 120 * jit, 210 * jit, t + 0.13, 0.08, 0.13);
        this.noise(t + 0.15, 0.16, 0.1, 'lowpass', 700);
        break;
      case 'reed': {
        // three cut lengths, a fourth and then a whole step apart; breath first, then a reedy note that sags as it dies
        const notes = String(arg ?? '0');
        for (let i = 0; i < Math.min(notes.length, REED_LONGEST); i++) {
          const hz = REED_HZ[Number(notes[i])];
          if (!hz) continue; // ('-': a rest)
          const at = t + i * REED_STEP;
          this.noise(at, 0.09, 0.035, 'bandpass', hz * 3.1, 1.2);
          this.tone('triangle', hz * 0.985, hz, at + 0.02, 0.34, 0.1, 0.03);
          this.tone('sine', hz * 2.98, hz * 3, at + 0.03, 0.22, 0.022, 0.03);
        }
        break;
      }
      case 'bountyFar': {
        // the same bell, far off: no partial, no coin, scaled by the level given (0.15..1 of 0.045)
        const k = Math.max(0.15, Math.min(1, Number(arg) || 0.5));
        this.tone('sine', 293.66 * jit, 293.66 * jit, t, 0.9, 0.045 * k, 0.03);
        break;
      }
    }
  }
}

export const sfx = new Sfx();

// ------------------------------------------------------------ version notice
const AGE_LINES = [
  'A new age dawns over Hollowmarch…',
  'The winds over Hollowmarch have shifted…',
  'Something stirred while you were away…',
  'The old stones hum a different tune…',
  'The realm remembers, and the realm changes…',
];

/** Current build version (injected by Vite; fallback for odd environments). */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

/**
 * Decide whether to show the "new age" banner. Returns the line to show, or null.
 * `fresh` = brand-new character (never shows a notice).
 */
export function versionNotice(lastSeen: string | undefined, current: string, fresh = false, pick = Math.random): string | null {
  if (fresh || lastSeen === current) return null;
  return AGE_LINES[Math.floor(pick() * AGE_LINES.length) % AGE_LINES.length];
}
