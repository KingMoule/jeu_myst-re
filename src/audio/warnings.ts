/**
 * Danger told before it falls: a creature that gathers itself for its great blow (the marks one sees on the ground,
 * behaviors.ts) is heard doing so, from its side, over exactly the time it takes, so the end of the sound is the blow; and
 * one that turns on the player unprovoked is heard as it does. A hidden one gives nothing away.
 * One voice a kind of move, pitched by the creature's size; what is meant for the player is told in full, what is meant
 * for others near by more softly, and at most three at once. It is told on the game's own state, on the server's page as
 * in solo, and plays with the effects (the Sound setting and the volume), whatever the land's ambient setting says; the
 * land steps back meanwhile (`telling`). It stops with the danger: a creature dead, gone, out of reach or its blow
 * called off dies away at once, and gives its channel back.
 */
import type { MonsterShape } from '../data/monsters';
import type { Game, Monster } from '../game/game';
import { isMe } from '../game/actor';
import { PlacedSound, spot } from './placed';
import { burst, filter, rnd, tone, type Out } from './synth';
import { heard } from './townear';

export type Voice = 'growl' | 'rattle' | 'drum' | 'horn' | 'breath' | 'creak' | 'gurgle' | 'keen' | 'grind';

/** How far a warning carries: whole over the length of the move, nothing past the edge of the screen. */
export const WARN_REACH: readonly [number, number] = [5, 20];
/** Loudness where it stands, and the share of it for a blow meant for others. */
export const WARN_LEVEL = 0.1;
export const FOR_OTHERS = 0.4;
/** Most at once: those meant for the player, and all others. */
export const WARN_CAPS = { mine: 2, others: 1 };
/** Seconds between two that merely turn on the player (a pack is told once). */
export const TURN_GAP = 3.5;
/** What evens the voices out to the ear (measured one by one, soundcheck.mjs `warn:`): clicks and blows are short, a cry is piercing. */
export const EVEN: Record<Voice, number> = { growl: 1.35, rattle: 1.8, drum: 1.6, horn: 0.9, breath: 0.85, creak: 1.1, gurgle: 0.85, keen: 0.58, grind: 1.55 };
/** Too late to be of any use, told so shortly before the blow. */
const LATE = 0.25;
const AT_ONCE = 0.004;
/** Seconds between two looks at the creatures about. */
const EVERY = 0.1;
/** Seconds a warning takes to die away once its cause is gone. */
const HUSH = 0.12;

/** A warning being told, one for each channel. */
interface Told {
  /** Whose, while it is watched (null: it came to pass, or was hushed). */
  m: Monster | null;
  /** Its place in MOVES (-1: it merely turned on the player), and the game's time it comes to pass. */
  move: number;
  at: number;
  /** Its channel, and the context's time its sound ends. */
  mine: boolean;
  chan: number;
  until: number;
  /** Its own gain (what hushes it) and its sources. */
  gain: GainNode | null;
  srcs: AudioScheduledSourceNode[];
}
const silent = (): Told => ({ m: null, move: -1, at: 0, mine: false, chan: 0, until: 0, gain: null, srcs: [] });

/** A coat of thorns and a shut shell stand a while: their last second is the warning. */
const LAST = 1;
const last = (until: number | undefined, now: number) => (until !== undefined && until - now <= LAST ? until : undefined);

/** Each great blow: when it falls (undefined: not on its way), the voice it gathers itself with, its pitch (Hz). */
export const MOVES: readonly { of: (m: Monster, now: number) => number | undefined; voice: Voice; hz: number }[] = [
  { of: (m) => m.charge?.off, voice: 'drum', hz: 150 }, // hooves pawing the ground
  { of: (m) => m.volley?.off, voice: 'rattle', hz: 1900 }, // spines on edge
  { of: (m) => m.surge?.off, voice: 'drum', hz: 190 }, // claws on the shingle
  { of: (m) => m.sweep?.off, voice: 'breath', hz: 520 },
  { of: (m) => m.thornOff, voice: 'growl', hz: 92 },
  { of: (m, now) => (m.thornBurst ? last(m.thornUntil, now) : undefined), voice: 'rattle', hz: 1300 },
  { of: (m, now) => (m.shellSnap ? last(m.shellUntil, now) : undefined), voice: 'creak', hz: 95 },
  { of: (m) => m.lungeOff, voice: 'gurgle', hz: 240 },
  { of: (m) => m.rallyOff, voice: 'horn', hz: 233 },
  { of: (m) => m.leapOff, voice: 'growl', hz: 125 },
  { of: (m) => m.hurl?.off, voice: 'grind', hz: 300 },
  { of: (m) => m.swoopOff, voice: 'keen', hz: 1350 },
  { of: (m) => m.webOff, voice: 'rattle', hz: 2600 },
  { of: (m) => m.rootOff, voice: 'creak', hz: 62 },
  { of: (m) => m.dragOff, voice: 'gurgle', hz: 170 },
  { of: (m) => m.smokeOff, voice: 'breath', hz: 330 },
  { of: (m) => m.dustOff, voice: 'breath', hz: 660 }, // wings drawn back, full of dust
  { of: (m) => m.thrum?.off, voice: 'gurgle', hz: 125 }, // a throat that swells
  { of: (m) => m.ring?.end, voice: 'rattle', hz: 1150 }, // claws round the circle, faster until it closes
  { of: (m) => m.banner?.up, voice: 'horn', hz: 175 },
  { of: (m, now) => last(m.stompOff, now), voice: 'grind', hz: 120 }, // a foot like a landslip, lifted
  { of: (m) => m.chain?.off, voice: 'creak', hz: 84 }, // a chain drawn taut
];

/** How each shape turns on one: a shorter word in its own voice. */
export const TURNS: Partial<Record<MonsterShape, readonly [Voice, number]>> = {
  beast: ['growl', 105], bear: ['growl', 74], toad: ['growl', 140], stag: ['breath', 620], ram: ['breath', 560], bird: ['keen', 1500],
  humanoid: ['growl', 165], captain: ['growl', 150], imp: ['keen', 1150], crawler: ['rattle', 2500], urchin: ['rattle', 2000], crab: ['rattle', 1500],
  serpent: ['breath', 2100], snapper: ['creak', 100], shell: ['creak', 80], treeling: ['creak', 62], golem: ['grind', 260], brute: ['growl', 84],
  pike: ['gurgle', 230], wraith: ['breath', 430], wisp: ['keen', 1800], moth: ['breath', 900], newt: ['gurgle', 120], salamander: ['breath', 1700], warlord: ['growl', 158],
  hare: ['breath', 1500], brock: ['growl', 190], cairn: ['grind', 170], yoke: ['growl', 90],
};

/** The blow a creature gathers itself for: its place in MOVES, -1 for none. */
export function moveOf(m: Monster, now: number): number {
  for (let i = 0; i < MOVES.length; i++) {
    const at = MOVES[i].of(m, now);
    if (at !== undefined && at > now) return i;
  }
  return -1;
}

export class Warnings extends PlacedSound<never, keyof typeof WARN_CAPS> {
  /** The blow last told of each creature (when it falls), and those that are already on the player. */
  private told = new WeakMap<Monster, number>();
  private onMe = new WeakSet<Monster>();
  private wait = 0;
  private turned = 0;
  private spare = spot();
  private readonly slots = Array.from({ length: WARN_CAPS.mine + WARN_CAPS.others }, silent);
  /** The sources of the warning being made. */
  private voiced: AudioScheduledSourceNode[] = [];

  constructor() {
    super([], WARN_CAPS, { mine: 'first', others: 'first' });
  }
  protected make(): AudioNode {
    throw new Error('no layers');
  }

  /** Is one meant for the player sounding (the land steps back)? */
  get telling(): boolean {
    if (!this.gr) return false;
    const t = this.gr.ctx.currentTime;
    for (const w of this.slots) if (w.mine && t < w.until) return true;
    return false;
  }

  /** Each frame: `out` the effects' output (null: sound off). */
  update(dt: number, g: Game, out: Out | null) {
    this.turned -= dt;
    this.wait -= dt;
    this.watch(g);
    if (this.wait <= 0) {
      this.wait = EVERY;
      this.look(g, out);
    }
    // (once built it stands ready: a warning cannot wait for its channel to swell)
    if (this.gr && !this.begin(out, true, 1, AT_ONCE)) this.rest();
  }

  /** A warning is worth what it says only while what it told of is still coming. */
  private watch(g: Game) {
    if (!this.gr) return;
    for (const w of this.slots) {
      const m = w.m;
      if (!m) continue;
      // (it fell as told: the end of the sound is the blow, and keeps its tail)
      if (g.now >= w.at) {
        w.m = null;
        continue;
      }
      const dx = m.x - g.p.x;
      const dy = m.y - g.p.y;
      const off = w.move < 0 ? !isMe(g, m.target) : MOVES[w.move].of(m, g.now) !== w.at;
      if (off || m.dead || dx * dx + dy * dy >= WARN_REACH[1] ** 2 || !g.monsters.includes(m)) this.hush(w, m);
    }
  }

  private hush(w: Told, m: Monster) {
    const t = this.gr!.ctx.currentTime;
    const gain = w.gain!.gain;
    gain.setValueAtTime(gain.value, t);
    gain.linearRampToValueAtTime(0, t + HUSH);
    for (const src of w.srcs) {
      src.onended = () => src.disconnect();
      src.stop(t + HUSH);
    }
    this.release(w.mine ? 'mine' : 'others', w.chan);
    // (still on its way when it comes back into earshot: told anew)
    this.told.delete(m);
    w.m = null;
    w.until = 0;
  }

  private look(g: Game, out: Out | null) {
    for (const m of g.monsters) {
      const dx = m.x - g.p.x;
      const dy = m.y - g.p.y;
      if (dx * dx + dy * dy >= WARN_REACH[1] ** 2 || m.dead) continue;
      const mine = isMe(g, m.target);
      const fresh = mine && !this.onMe.has(m);
      if (fresh) this.onMe.add(m);
      else if (!mine) this.onMe.delete(m);
      // (seen and not heard: what lies in wait is found by looking)
      if (m.lurk) continue;
      const k = moveOf(m, g.now);
      if (k >= 0) {
        const at = MOVES[k].of(m, g.now)!;
        if (this.told.get(m) === at) continue;
        this.told.set(m, at);
        if (at - g.now < LATE) continue;
        const w = this.tell(out, m, dx, dy, mine, MOVES[k].voice, MOVES[k].hz, at - g.now, 1);
        if (w) (w.move = k), (w.at = at);
      } else if (fresh && m.def.aggro > 0 && m.hp >= m.maxHp && this.turned <= 0) {
        const t = TURNS[m.def.shape];
        const w = t && this.tell(out, m, dx, dy, true, t[0], t[1], 0.45, 0.6);
        if (w) (w.move = -1), (w.at = g.now + 0.45), (this.turned = TURN_GAP);
      }
    }
  }

  private tell(out: Out | null, m: Monster, dx: number, dy: number, mine: boolean, voice: Voice, hz: number, secs: number, force: number): Told | null {
    if (!this.begin(out, true, 1, AT_ONCE)) return null;
    const { ctx } = this.gr!;
    const s = heard(dx, dy, WARN_REACH, 0, this.spare);
    // (it must be read from any side: never as dull as the air alone would make it)
    s.hz = Math.max(s.hz, 3500);
    const v = WARN_LEVEL * EVEN[voice] * Math.sqrt(s.v) * force * (mine ? 1 : FOR_OTHERS);
    const c = this.at(mine ? 'mine' : 'others', s, secs, voice);
    if (!c) return null;
    const own = ctx.createGain();
    own.connect(c.to);
    this.voiced = [];
    // a great body speaks lower
    this[voice](ctx, own, c.t, secs, v, (hz * rnd(0.97, 1.03)) / Math.sqrt(Math.max(0.6, m.size || 1)));
    const w = this.slots[(mine ? 0 : WARN_CAPS.mine) + c.i];
    w.m = m;
    w.mine = mine;
    w.chan = c.i;
    w.until = c.t + secs;
    w.gain = own;
    w.srcs = this.voiced;
    return w;
  }

  // ------------------------------------------------------------ the voices: each rises, and ends where the blow falls
  /** `n` beats that come ever closer, `each` given its moment and how far along it is (0..1). */
  private beats(t: number, secs: number, n: number, each: (at: number, k: number) => void) {
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      each(t + (secs - 0.08) * (1 - (1 - k) ** 1.6), k);
    }
  }

  /** A source shaped to swell to the end and stop short: through a band, and shaken at `shake` Hz when it has a throat. */
  private swell(ctx: AudioContext, to: AudioNode, src: AudioScheduledSourceNode, t: number, secs: number, v: number, band: BiquadFilterNode, shake = 0) {
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v * 0.45), t + Math.min(0.12, secs * 0.25));
    g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v), t + secs * 0.88);
    g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    if (shake) {
      const am = ctx.createGain();
      am.gain.value = 0.65;
      const o = ctx.createOscillator();
      o.frequency.value = shake;
      const depth = ctx.createGain();
      depth.gain.value = 0.35;
      o.connect(depth).connect(am.gain);
      o.start(t);
      o.stop(t + secs + 0.02);
      this.voiced.push(o);
      src.connect(band).connect(am).connect(g).connect(to);
    } else src.connect(band).connect(g).connect(to);
    src.start(t);
    src.stop(t + secs + 0.02);
    this.voiced.push(src);
  }
  private saw(ctx: AudioContext, t: number, secs: number, f0: number, f1: number): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f1, t + secs);
    return o;
  }
  private air(ctx: AudioContext): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = this.white;
    s.loop = true;
    return s;
  }

  /** A throat: a low rough note that climbs. */
  private growl(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    const band = filter(ctx, 'bandpass', hz * 4, 1);
    band.frequency.setValueAtTime(hz * 4, t);
    band.frequency.linearRampToValueAtTime(hz * 6.5, t + secs);
    this.swell(ctx, to, this.saw(ctx, t, secs, hz, hz * 1.35), t, secs, v * 1.5, band, 24);
  }
  /** Dry clicks. */
  private rattle(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    this.beats(t, secs, Math.round(5 + secs * 8), (at, k) => this.voiced.push(burst(ctx, this.white!, to, at, 0.03, v * (0.7 + 1.1 * k), 'bandpass', hz * (0.85 + 0.35 * k), 0.002, 3)));
  }
  /** Blows on the ground. */
  private drum(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    this.beats(t, secs, Math.round(3 + secs * 3), (at, k) => {
      this.voiced.push(tone(ctx, to, 'triangle', hz * 1.6, hz * 0.8, at, 0.11, v * (0.6 + 0.6 * k), 0.004));
      this.voiced.push(burst(ctx, this.white!, to, at, 0.05, v * (0.3 + 0.4 * k), 'bandpass', 900, 0.003));
    });
  }
  /** A horn: a note, and the fifth above it held to the end. */
  private horn(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    const o = this.saw(ctx, t, secs, hz, hz);
    o.frequency.setValueAtTime(hz, t + secs * 0.3);
    o.frequency.linearRampToValueAtTime(hz * 1.5, t + secs * 0.36);
    this.swell(ctx, to, o, t, secs, v * 0.9, filter(ctx, 'lowpass', 1100, 1));
  }
  /** A breath drawn in, ever higher. */
  private breath(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    const band = filter(ctx, 'bandpass', hz, 1.8);
    band.frequency.setValueAtTime(hz, t);
    band.frequency.exponentialRampToValueAtTime(hz * 2.4, t + secs);
    this.swell(ctx, to, this.air(ctx), t, secs, v * 2.2, band);
  }
  /** Wood (or shell) bent slowly. */
  private creak(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    this.swell(ctx, to, this.saw(ctx, t, secs, hz * 0.55, hz * 1.5), t, secs, v * 2.4, filter(ctx, 'bandpass', 760, 3.5));
  }
  /** Bubbles that come up. */
  private gurgle(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    this.beats(t, secs, Math.round(4 + secs * 7), (at, k) => this.voiced.push(tone(ctx, to, 'sine', hz * (1 + 0.9 * k), hz * (1.7 + 1.5 * k), at, 0.09, v * (0.6 + 0.6 * k), 0.012)));
  }
  /** A thin cry that stoops. */
  private keen(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    this.voiced.push(tone(ctx, to, 'triangle', hz, hz * 1.35, t, secs * 0.4, v * 0.55, secs * 0.15));
    this.voiced.push(tone(ctx, to, 'triangle', hz * 1.45, hz * 0.95, t + secs * 0.42, secs * 0.58, v * 0.75, secs * 0.2));
  }
  /** Stone on stone, lifted. */
  private grind(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, hz: number) {
    const band = filter(ctx, 'bandpass', hz, 1.2);
    band.frequency.setValueAtTime(hz, t);
    band.frequency.linearRampToValueAtTime(hz * 1.9, t + secs);
    this.swell(ctx, to, this.air(ctx), t, secs, v * 2.2, band, 17);
  }
}

export const warnings = new Warnings();
