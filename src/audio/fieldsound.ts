/**
 * The sounds of what is done about the player (procedural WebAudio, no files), from what field.ts says is there: others'
 * blows by their weapon and by what they strike, the strokes of those at work, creatures that call and fall (beasts.ts),
 * the strokes of the player's own tool between two harvests or two pieces made, the sack, the weir and the woodcutter of the first lands.
 * All of it stands under the player's own feedback: softer than a blow of theirs, thinned as the crowd grows
 * (`crowdShare`, `blowGap`), silent for a moment after each cue of their own (`HOLD`) and while a creature gives warning.
 * Eight channels and one long layer at most (placed.ts, `FIELD_CAPS`). Follows "Ambient sounds of the land".
 */
import { SACK } from '../data/firstlands';
import type { Game, Monster } from '../game/game';
import { lookAt } from '../render/waysiders';
import { cry, cryOf, CRY_SECS } from './beasts';
import { FIELD_KEEP, FIELD_REACH, blowGap, callRate, craftLeft, crowdShare, free, hardHide, hear, ownBench, ownStrokeOf, ownWork, strokeOf, weaponOf, workOf, type Bench, type Doer, type FieldEar, type Weapon, type Work } from './field';
import { Pace, PlacedSound, spot, type Spot } from './placed';
import { turn } from './sfx';
import { burst, filter, rnd, tone, type Out } from './synth';

/** Loudness of each sound where it stands (the master volume, 0.6 at first, comes on top). */
export const FIELD_LEVEL = { blow: 0.075, work: 0.05, call: 0.04, fall: 0.055, chop: 0.09, sack: 0.05, weir: 0.03 };
/** Most at once. */
export const FIELD_CAPS = { blow: 3, work: 2, beast: 2, thing: 1 };
/** Seconds after a cue of the player's own in which no blow of another's begins. */
export const HOLD = 0.12;
/** The player's own tool: its first strokes at a place, what they settle to over `settle` strokes, and the share of a rod's sways heard. */
export const OWN_WORK = { first: 1, later: 0.5, settle: 40, rod: 0.45 };
/** Against others' work at arm's length: what is soft by nature is lifted over the land's own bed (-54 dBA by day). */
export const OWN_LIFT: Record<Work, number> = { logging: 1.4, mining: 1, stonewright: 1, herbalism: 1.5, fishing: 1.2 };
/** Seconds kept free round the cue of a harvest: after it, and before the next one is due. */
export const CLEAR = { after: 0.2, before: 0.15 };
/** The player at a bench: seconds from one stroke to the next, how long one lasts, its loudness against `FIELD_LEVEL.work`. */
export const BENCH: Record<Bench, readonly [gap: number, secs: number, level: number]> = {
  forge: [0.62, 0.2, 1], bellows: [0.8, 0.42, 1.5], hearth: [0.55, 0.26, 0.85], workbench: [0.46, 0.26, 1.3],
  alembic: [0.5, 0.2, 0.9], lodge: [0.42, 0.12, 1.2], tannery: [0.75, 0.4, 1.4], yard: [0.5, 0.1, 1.1],
};
/** The bench is under the player's hands. */
const HERE: Spot = { v: 1, hz: 9000, pan: 0 };
/** What is left of it all while a creature gives warning. */
const STEP_BACK = 0.4;
/** A run of strokes at work, then a rest (in strokes): never a machine's beat. */
const RUN = [4, 5] as const;
const REST = [5, 9] as const;
/** A fall is heard from a creature this near to where it fell (tiles). */
const FELL_BY = 1.5;

interface Seen {
  /** The renderer's time it was last looked at, its attack timer then, the stroke it was on, strokes left (below 0: of rest). */
  t: number;
  timer: number;
  stroke: number;
  left: number;
}

export class FieldSound extends PlacedSound<'weir', keyof typeof FIELD_CAPS> {
  private seen = new WeakMap<object, Seen>();
  private fallen = new WeakSet<object>();
  /** The creatures about at the last frame. */
  private known = new Array<Monster | null>(FIELD_KEEP.beasts).fill(null);
  private calls = new Pace();
  private drops = new Pace();
  private nextBlow = 0;
  private last = -1;
  private struck = false;
  private sackWas = -1;
  /** The player's own tool: the stroke it is on (NaN: not at work), strokes since they stood there, the last turn of pitch. */
  private beat = NaN;
  private stood = 0;
  private turned = 1;
  /** The bench they stand at, the renderer's time of the next stroke there, strokes since they came. */
  private bench: Bench | null = null;
  private nextStroke = 0;
  private pieces = 0;
  private spare = spot();

  constructor() {
    super(['weir'], FIELD_CAPS, { blow: 'near', beast: 'near' });
  }
  protected make(_k: 'weir', ctx: AudioContext): AudioNode {
    return this.weir(ctx);
  }

  /**
   * Each frame: `ear` from scanField, `clock` the renderer's (it says when a tool lands), `own` the context's time of the
   * player's last cue in a fight, `reaped` that of their last harvest (sfx.ts), `back`: a warning sounds.
   */
  update(dt: number, g: Game, ear: FieldEar, clock: number, night: number, out: Out | null, own = -9, back = false, reaped = -9) {
    if (!this.gr && !ear.on) return;
    const on = this.begin(out, ear.on, back ? STEP_BACK : 1, back ? 0.12 : 0.3);
    // (looked at though nothing may sound: what is not heard now is not heard late)
    this.falls(g, ear, on);
    if (!this.gr) return;
    this.layer('weir', on ? FIELD_LEVEL.weir * ear.weir.v : 0, ear.weir);
    const { ctx } = this.gr;
    const t = ctx.currentTime;
    this.blows(g, ear, clock, on && !back && t - own > HOLD, t);
    const clear = on && !back && t - reaped > CLEAR.after;
    this.ownStrokes(g, clock, clear);
    this.benchStrokes(g, clock, clear);
    this.strokes(g, ear, clock, on && !back);
    this.things(g, ear, on && !back);
    if (!on) return this.rest();
    const step = Math.min(dt, 0.1);
    if (ear.weir.v > 0 && this.drops.due(0.7 * step)) this.drop(ctx, ear.weir);
    if (!back && this.calls.due(callRate(ear.idle, night) * step)) this.call(ctx, g, ear);
  }

  // ------------------------------------------------------------ who does what
  private look(o: object, clock: number): Seen {
    let s = this.seen.get(o);
    if (!s) this.seen.set(o, (s = { t: -9, timer: Infinity, stroke: 0, left: 1 + Math.floor(Math.random() * RUN[1]) }));
    // (out of sight a while: what it did meanwhile is gone by)
    if (clock - s.t > 0.5) (s.timer = Infinity), (s.stroke = NaN);
    s.t = clock;
    return s;
  }

  private blows(g: Game, ear: FieldEar, clock: number, may: boolean, t: number) {
    const { fighters } = ear;
    for (let i = 0; i < fighters.n; i++) {
      const f = fighters.at[i];
      const s = this.look(f.rt!, clock);
      const { timer } = f.rt!;
      const struck = timer > s.timer + 0.05;
      s.timer = timer;
      if (!struck || !may || t < this.nextBlow) continue;
      if (this.blow(g, f, crowdShare(ear.crowd))) this.nextBlow = t + blowGap(ear.crowd) * rnd(0.8, 1.5);
    }
  }

  /** The player's own tool, as it lands: at every stroke, softer once they have stood there a while. */
  private ownStrokes(g: Game, clock: number, may: boolean) {
    const kind = ownWork(g);
    if (!kind) return void ((this.beat = NaN), (this.stood = 0));
    const rod = kind === 'fishing';
    const k = ownStrokeOf(clock, rod);
    const fresh = k > this.beat;
    this.beat = k;
    if (!fresh) return;
    const { first, later, settle } = OWN_WORK;
    const v = OWN_LIFT[kind] * (later + (first - later) * Math.max(0, 1 - this.stood++ / settle));
    if (!may || (rod && Math.random() > OWN_WORK.rod)) return;
    const a = g.action!;
    if (a.type !== 'gather' && a.type !== 'dig') return;
    // (the harvest is about to be told: one sound, not two)
    if (a.type === 'gather' && g.playerGatherTime(a.node) - a.timer < CLEAR.before) return;
    const s = hear(a.node.x + 0.5 - g.p.x, a.node.y + 0.5 - g.p.y, FIELD_REACH.work, this.spare);
    if (rod) return this.dip(s, v);
    this.work(kind, s, v, (this.turned = turn(this.turned)), `own ${kind}`);
  }

  /** What the player makes, stroke by stroke by what is done at that bench: softer as a long batch goes on, silent round each piece's cue. */
  private benchStrokes(g: Game, clock: number, may: boolean) {
    const kind = ownBench(g);
    if (kind !== this.bench) {
      this.nextStroke = clock + rnd(0.15, 0.35);
      this.pieces = 0;
      this.bench = kind;
    }
    if (!kind || clock < this.nextStroke) return;
    const [gap, secs, level] = BENCH[kind];
    this.nextStroke = clock + gap * rnd(0.85, 1.25);
    // (a stroke is over before its piece is told)
    if (!may || craftLeft(g) < secs + 0.05) return;
    const { first, later, settle } = OWN_WORK;
    this.atBench(kind, secs, FIELD_LEVEL.work * level * (later + (first - later) * Math.max(0, 1 - this.pieces++ / settle)) * rnd(0.6, 1));
  }

  private strokes(g: Game, ear: FieldEar, clock: number, may: boolean) {
    const { workers } = ear;
    for (let i = 0; i < workers.n; i++) {
      const { a, rt } = workers.at[i];
      const kind = rt!.node && workOf(rt!.node.def.skill);
      if (!kind) continue;
      const s = this.look(rt!, clock);
      const k = strokeOf(clock, a!.x);
      const fresh = k !== s.stroke && s.stroke === s.stroke;
      s.stroke = k;
      if (!fresh) continue;
      if (s.left === 0) s.left = -REST[0] - Math.floor(Math.random() * REST[1]);
      if (s.left < 0) {
        if (++s.left === 0) s.left = RUN[0] + Math.floor(Math.random() * RUN[1]);
        continue;
      }
      s.left--;
      // (while the player works, one of the two channels is theirs)
      if (may && ((this.beat !== this.beat && !this.bench) || !this.sounding('work'))) this.work(kind, hear(a!.x - g.p.x, a!.y - g.p.y, FIELD_REACH.work, this.spare), 1 / Math.sqrt(workers.n));
    }
  }

  /** What dies near by, whoever felled it (g.fx: the puff one sees, in the solo game and on the realm's page alike). */
  private falls(g: Game, ear: FieldEar, may: boolean) {
    for (const f of g.fx) {
      if (f.kind !== 'death' || this.fallen.has(f)) continue;
      this.fallen.add(f);
      if (!may) continue;
      let best = FELL_BY * FELL_BY;
      let at = -1;
      for (let i = 0; i < this.known.length; i++) {
        const m = this.known[i];
        // (the same puff rises from a chest or a cart: who still stands did not fall)
        const d2 = m && (m.dead || !g.monsters.includes(m)) ? (m.x - f.x) ** 2 + (m.y - f.y) ** 2 : best;
        if (d2 < best) (best = d2), (at = i);
      }
      if (at < 0) continue;
      const m = this.known[at]!;
      this.voice(this.gr!.ctx, m.def, m.size, hear(f.x - g.p.x, f.y - g.p.y, ear.fall, this.spare), true);
    }
    // (kept past the look that no longer finds the dead)
    for (let i = 0; i < this.known.length; i++) this.known[i] = i < ear.beasts.n ? ear.beasts.at[i].m : null;
  }

  private call(ctx: AudioContext, g: Game, ear: FieldEar) {
    const { n, at } = ear.beasts;
    const from = Math.floor(Math.random() * n);
    for (let i = 0; i < n; i++) {
      const m = at[(from + i) % n].m!;
      // (the same one twice running only when it is alone)
      if (!free(m) || (m.id === this.last && ear.idle > 1)) continue;
      this.last = m.id;
      return this.voice(ctx, m.def, m.size, hear(m.x - g.p.x, m.y - g.p.y, ear.call, this.spare), false);
    }
  }

  private things(g: Game, ear: FieldEar, may: boolean) {
    const c = ear.cutter;
    if (c) {
      const down = lookAt('cutter', c.pose, c.t) === 'strike';
      if (down && !this.struck && may) this.chop(hear(c.x - g.p.x, c.y - g.p.y, FIELD_REACH.chop, this.spare), 1);
      this.struck = down;
    }
    if (ear.sack) {
      // drawn back while its ring shows, then let go: 0 hanging, 1 drawn
      const left = SACK.every - ((g.wallClock() / 1000) % SACK.every);
      const now = left < SACK.shown[0][1] ? 1 : 0;
      if (this.sackWas >= 0 && now !== this.sackWas && may) this.sack(hear(ear.sack.x + 0.5 - g.p.x, ear.sack.y + 0.5 - g.p.y, FIELD_REACH.sack, this.spare), now === 1);
      this.sackWas = now;
    } else this.sackWas = -1;
  }

  // ------------------------------------------------------------ the sounds
  private voice(ctx: AudioContext, def: Parameters<typeof cryOf>[0], size: number, s: Spot, fall: boolean) {
    const [throat, hz] = cryOf(def);
    const c = this.at('beast', s, CRY_SECS[throat], throat);
    if (!c) return;
    // (a great body speaks lower)
    cry(ctx, this.white!, c.to, c.t, [throat, hz / Math.sqrt(Math.max(0.6, size || 1))], (fall ? FIELD_LEVEL.fall : FIELD_LEVEL.call * rnd(0.65, 1)) * s.v, fall);
  }

  private blow(g: Game, f: Doer, share: number): boolean {
    const m = f.rt!.target;
    const s = hear((m ?? f.a!).x - g.p.x, (m ?? f.a!).y - g.p.y, FIELD_REACH.blow, this.spare);
    // (never as bright as the player's own, however near)
    s.hz = Math.min(s.hz, 4200);
    const kind = weaponOf(f.a!);
    const c = this.at('blow', s, 0.3, kind);
    if (!c) return false;
    this.hit(kind, !!m && hardHide(m.def), c, FIELD_LEVEL.blow * s.v * share * rnd(0.55, 1));
    return true;
  }

  /** What the weapon does in the air, then what it does to the hide. */
  private hit(kind: Weapon, hard: boolean, { to, t }: { to: AudioNode; t: number }, v: number) {
    const { ctx } = this.gr!;
    const w = this.white!;
    const j = rnd(0.86, 1.16);
    let at = t;
    if (kind === 'sword') {
      burst(ctx, w, to, t, 0.045, v * 0.6, 'bandpass', 3100 * j, 0.004, 1.5);
      tone(ctx, to, 'sine', 1080 * j, 1060 * j, t + 0.012, 0.13, v * 0.22, 0.002);
    } else if (kind === 'axe') {
      burst(ctx, w, to, t, 0.1, v * 0.5, 'bandpass', 900 * j, 0.05);
      at = t + 0.05;
    } else if (kind === 'bow') {
      tone(ctx, to, 'triangle', 410 * j, 250 * j, t, 0.075, v * 0.7, 0.002);
      at = t + 0.09;
    } else if (kind === 'staff') {
      burst(ctx, w, to, t, 0.16, v * 0.8, 'bandpass', 720 * j, 0.06, 2);
      tone(ctx, to, 'sine', 620 * j, 370 * j, t + 0.03, 0.14, v * 0.45, 0.02);
      at = t + 0.09;
    }
    if (hard) {
      tone(ctx, to, 'triangle', 660 * j, 520 * j, at, 0.05, v * 0.8, 0.002);
      burst(ctx, w, to, at, 0.03, v * 0.7, 'bandpass', 1900 * j, 0.002, 2);
    } else {
      tone(ctx, to, 'sine', 150 * j, 78 * j, at, 0.1, v * 1.1, 0.003);
      burst(ctx, w, to, at, 0.05, v * 0.5, 'lowpass', 600 * j, 0.003);
    }
  }

  private work(kind: Work, s: Spot, share: number, j = rnd(0.92, 1.09), as: string = kind) {
    if (kind === 'logging') return as === kind ? this.chop(s, 0.7 * share) : this.chop(s, 0.7 * share, j, as);
    // (a line is only cast now and then)
    if (kind === 'fishing' && Math.random() < 0.8) return;
    const c = this.at('work', s, 0.3, as);
    if (!c) return;
    const { ctx } = this.gr!;
    const w = this.white!;
    const v = FIELD_LEVEL.work * s.v * share * rnd(0.55, 1);
    if (kind === 'mining') {
      tone(ctx, c.to, 'sine', 1560 * j, 1540 * j, c.t, 0.16, v * 0.3, 0.002);
      tone(ctx, c.to, 'triangle', 470 * j, 330 * j, c.t, 0.05, v * 0.7, 0.002);
      burst(ctx, w, c.to, c.t, 0.035, v * 0.8, 'bandpass', 2500 * j, 0.002);
      if (Math.random() < 0.35) burst(ctx, w, c.to, c.t + rnd(0.1, 0.17), 0.06, v * 0.35, 'bandpass', 1400 * j, 0.01);
    } else if (kind === 'stonewright') {
      burst(ctx, w, c.to, c.t, 0.03, v, 'bandpass', 2000 * j, 0.002, 2);
      tone(ctx, c.to, 'triangle', 760 * j, 730 * j, c.t, 0.05, v * 0.6, 0.002);
    } else if (kind === 'herbalism') {
      burst(ctx, w, c.to, c.t, 0.13, v * 0.6, 'bandpass', 2700 * j, 0.05);
    } else {
      tone(ctx, c.to, 'sine', 340 * j, 610 * j, c.t, 0.1, v * 0.8, 0.008);
      burst(ctx, w, c.to, c.t + 0.02, 0.18, v * 0.6, 'lowpass', 800, 0.02);
    }
  }

  /** One stroke at the player's bench. */
  private atBench(kind: Bench, secs: number, v: number) {
    const c = this.at('work', HERE, secs, `own ${kind}`);
    if (!c) return;
    const { ctx } = this.gr!;
    const w = this.white!;
    const { to, t } = c;
    const j = (this.turned = turn(this.turned));
    if (kind === 'forge') {
      // hot iron: a dull clank that does not ring as the smith's cold anvil does
      tone(ctx, to, 'triangle', 250 * j, 130 * j, t, 0.08, v, 0.002);
      tone(ctx, to, 'sine', 690 * j, 680 * j, t, 0.16, v * 0.4, 0.002);
      burst(ctx, w, to, t, 0.04, v * 0.8, 'bandpass', 1500 * j, 0.002);
    } else if (kind === 'bellows') {
      burst(ctx, w, to, t, 0.4, v, 'bandpass', 430 * j, 0.16, 0.8);
      if (Math.random() < 0.3) burst(ctx, w, to, t + rnd(0.1, 0.3), 0.025, v * 0.4, 'highpass', 2400 * j, 0.002);
    } else if (kind === 'hearth') {
      // turned in the pan; now and then the spoon on its rim
      burst(ctx, w, to, t, 0.24, v * 0.7, 'bandpass', 2300 * j, 0.07, 0.8);
      if (Math.random() < 0.3) tone(ctx, to, 'triangle', 830 * j, 800 * j, t + 0.06, 0.07, v * 0.6, 0.003);
    } else if (kind === 'workbench') {
      // a plane along the grain
      burst(ctx, w, to, t, 0.24, v, 'bandpass', 1250 * j, 0.08, 1.3);
    } else if (kind === 'alembic') {
      const f = 360 * j;
      tone(ctx, to, 'sine', f, f * 1.5, t, 0.07, v, 0.012);
      if (Math.random() < 0.6) tone(ctx, to, 'sine', f * 1.2, f * 1.7, t + rnd(0.07, 0.12), 0.06, v * 0.7, 0.012);
    } else if (kind === 'lodge') {
      // a small knife in horn
      burst(ctx, w, to, t, 0.1, v * 0.8, 'bandpass', 1850 * j, 0.025, 2);
      tone(ctx, to, 'triangle', 540 * j, 470 * j, t, 0.05, v * 0.35, 0.004);
    } else if (kind === 'tannery') {
      burst(ctx, w, to, t, 0.38, v, 'bandpass', 640 * j, 0.15, 0.9);
    } else {
      // a chisel on stone
      burst(ctx, w, to, t, 0.03, v, 'bandpass', 2000 * j, 0.002, 2);
      tone(ctx, to, 'triangle', 720 * j, 690 * j, t, 0.06, v * 0.6, 0.002);
    }
  }

  /** A blade into wood. */
  private chop(s: Spot, k: number, j = rnd(0.9, 1.1), as = 'chop') {
    const c = this.at('work', s, 0.25, as);
    if (!c) return;
    const { ctx } = this.gr!;
    const v = FIELD_LEVEL.chop * s.v * k * rnd(0.7, 1);
    burst(ctx, this.white!, c.to, c.t, 0.05, v, 'bandpass', 830 * j, 0.002, 1.6);
    tone(ctx, c.to, 'triangle', 215 * j, 120 * j, c.t, 0.09, v * 0.9, 0.003);
    if (Math.random() < 0.25) burst(ctx, this.white!, c.to, c.t + rnd(0.07, 0.12), 0.05, v * 0.4, 'bandpass', 1500 * j, 0.004);
  }

  /** The player's own line on the water: a slow ripple, and the float that dips (falling, where a catch rises). */
  private dip(s: Spot, k: number) {
    const c = this.at('work', s, 0.35, 'own fishing');
    if (!c) return;
    const { ctx } = this.gr!;
    const v = FIELD_LEVEL.work * s.v * k * rnd(0.5, 1);
    const j = (this.turned = turn(this.turned));
    burst(ctx, this.white!, c.to, c.t, 0.3, v * 0.7, 'bandpass', 760 * j, 0.09, 0.8);
    if (Math.random() < 0.5) tone(ctx, c.to, 'sine', 430 * j, 290 * j, c.t + 0.05, 0.1, v * 0.6, 0.012);
  }

  /** The sack: the rope takes the weight as it is drawn back; let go, it comes through the air and pulls up short. */
  private sack(s: Spot, drawn: boolean) {
    const c = this.at('thing', s, drawn ? 0.7 : 0.6, drawn ? 'rope' : 'sack');
    if (!c) return;
    const { ctx } = this.gr!;
    const v = FIELD_LEVEL.sack * s.v;
    if (drawn) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f = rnd(70, 84);
      o.frequency.setValueAtTime(f, c.t);
      o.frequency.linearRampToValueAtTime(f * 1.5, c.t + 0.6);
      const e = ctx.createGain();
      e.gain.value = 0.0001;
      e.gain.setValueAtTime(0.0001, c.t);
      e.gain.exponentialRampToValueAtTime(Math.max(2e-4, v * 1.4), c.t + 0.35);
      e.gain.exponentialRampToValueAtTime(0.0001, c.t + 0.62);
      o.connect(filter(ctx, 'bandpass', 980, 5)).connect(e).connect(c.to);
      o.start(c.t);
      o.stop(c.t + 0.64);
      return;
    }
    burst(ctx, this.white!, c.to, c.t, 0.34, v * 1.5, 'bandpass', 540, 0.1, 0.8);
    tone(ctx, c.to, 'sine', 118, 66, c.t + 0.16, 0.18, v * 1.6, 0.006);
  }

  /** The withies: the water combed through them, narrow and even, and a rustle of stems. */
  private weir(ctx: AudioContext): AudioNode {
    const mix = this.times(ctx, 1);
    const comb = filter(ctx, 'bandpass', 1050, 2);
    this.lfo(ctx, 0.23, 190, comb.frequency);
    const src = this.loop(ctx, 0.83);
    src.connect(comb).connect(mix);
    const g = this.times(ctx, 0.3);
    this.lfo(ctx, 1.3, 0.16, g.gain);
    src.connect(filter(ctx, 'bandpass', 2500, 1.2)).connect(g).connect(mix);
    return mix;
  }

  private drop(ctx: AudioContext, s: Spot) {
    const c = this.at('thing', s, 0.12, 'drop');
    if (!c) return;
    const f = rnd(480, 900);
    tone(ctx, c.to, 'sine', f, f * rnd(1.3, 1.6), c.t, 0.06, FIELD_LEVEL.weir * 0.5 * s.v * rnd(0.4, 1), 0.008);
  }
}

export const fieldSound = new FieldSound();
