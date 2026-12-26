/**
 * The voices of the realm's creatures: what each kind says when it is left alone, and how it falls. Twenty throats, each a
 * few oscillators or a burst of noise (synth.ts), pitched for the kind (`BEASTS`, by id, else by shape) and a little for
 * each creature of it, lower for a big one. Heard near by only, well under a warning (warnings.ts), which says something
 * a player must act on; these only say who is there. Who calls and when: field.ts, fieldsound.ts.
 */
import type { MonsterShape } from '../data/monsters';
import { burst, filter, rnd, tone } from './synth';

export type Throat =
  | 'grunt' | 'howl' | 'yip' | 'snuffle' | 'bleat' | 'bellow' | 'caw' | 'chitter' | 'croak' | 'hiss'
  | 'moan' | 'squelch' | 'creak' | 'rumble' | 'mutter' | 'cackle' | 'chime' | 'flutter' | 'blub' | 'puff';
export type Cry = readonly [throat: Throat, hz: number];

/** Every shape has a voice; kinds that share a shape and are not alike have their own below. */
export const SHAPE_CRY: Record<MonsterShape, Cry> = {
  slime: ['squelch', 170], beast: ['grunt', 105], humanoid: ['mutter', 128], imp: ['cackle', 340], golem: ['rumble', 95], wraith: ['moan', 205], toad: ['croak', 118],
  boss: ['rumble', 60], colossus: ['rumble', 52], horror: ['moan', 98], brute: ['grunt', 74], bird: ['caw', 640], crawler: ['chitter', 2900], treeling: ['creak', 52],
  serpent: ['hiss', 3300], shell: ['puff', 420], wisp: ['chime', 1320], ram: ['bleat', 305], captain: ['mutter', 104], urchin: ['chitter', 1900], crab: ['chitter', 1250],
  stag: ['bellow', 158], bear: ['grunt', 62], snapper: ['creak', 78], pike: ['blub', 160], moth: ['flutter', 1050], newt: ['croak', 84], salamander: ['hiss', 2300], warlord: ['mutter', 146],
  hare: ['yip', 1180], brock: ['snuffle', 420], cairn: ['rumble', 70], yoke: ['grunt', 0.7],
};
export const KIND_CRY: Readonly<Record<string, Cry>> = {
  wolf: ['howl', 330], stalker: ['howl', 262], drift_lurker: ['howl', 292], thicket_whelp: ['yip', 560], kindlehound: ['yip', 430], cinder_mole: ['snuffle', 760],
  husk: ['moan', 118], bandit: ['mutter', 122], raider: ['mutter', 112], ember_skulk: ['cackle', 270], fen_leaper: ['croak', 168], troll: ['grunt', 66], rime_bulwark: ['rumble', 122],
  fen_tender: ['moan', 262], lurker: ['moan', 164],
};
export const cryOf = (def: { id: string; shape: MonsterShape }): Cry => (Object.hasOwn(KIND_CRY, def.id) ? KIND_CRY[def.id] : SHAPE_CRY[def.shape]);

/** Seconds each throat takes at most, called and falling (what its channel is held for). */
export const CRY_SECS: Record<Throat, number> = {
  grunt: 0.8, howl: 1.5, yip: 0.5, snuffle: 0.8, bleat: 0.8, bellow: 1.2, caw: 0.7, chitter: 0.5, croak: 0.7, hiss: 0.8,
  moan: 1.6, squelch: 0.5, creak: 0.9, rumble: 1.1, mutter: 0.8, cackle: 0.6, chime: 0.9, flutter: 0.6, blub: 0.5, puff: 0.9,
};
/** What evens the throats out to the ear (measured one by one, soundcheck.mjs `cry:`). */
export const CRY_EVEN: Record<Throat, number> = {
  grunt: 1.95, howl: 0.39, yip: 0.58, snuffle: 3.5, bleat: 0.78, bellow: 0.86, caw: 0.89, chitter: 5, croak: 3, hiss: 0.7,
  moan: 2.7, squelch: 0.94, creak: 1.65, rumble: 3.6, mutter: 1.1, cackle: 0.78, chime: 0.19, flutter: 2.6, blub: 0.9, puff: 1.5,
};

/** A throat of its own: a rough note that bends over `f` (start, a third of the way, end), through one vowel, shaken at `shake` Hz. */
function voiced(ctx: AudioContext, to: AudioNode, t: number, secs: number, v: number, type: OscillatorType, f: readonly [number, number, number], vowel: number, q: number, shake = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f[0], t);
  o.frequency.linearRampToValueAtTime(f[1], t + secs * 0.35);
  o.frequency.linearRampToValueAtTime(f[2], t + secs);
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v), t + Math.max(0.012, secs * 0.18));
  g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v * 0.6), t + secs * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
  let from: AudioNode = o.connect(filter(ctx, 'bandpass', vowel, q));
  if (shake) {
    const am = ctx.createGain();
    am.gain.value = 0.62;
    const s = ctx.createOscillator();
    s.frequency.value = shake;
    const depth = ctx.createGain();
    depth.gain.value = 0.38;
    s.connect(depth).connect(am.gain);
    s.start(t);
    s.stop(t + secs + 0.02);
    from = from.connect(am);
  }
  from.connect(g).connect(to);
  o.start(t);
  o.stop(t + secs + 0.02);
}

/** A creature's voice at `t`: its everyday call, or (`fall`) the last of it, which sinks. */
export function cry(ctx: AudioContext, w: AudioBuffer, to: AudioNode, t: number, [throat, hz]: Cry, v: number, fall: boolean) {
  v *= CRY_EVEN[throat];
  const f = hz * rnd(0.95, 1.05);
  const some = (least: number, more: number) => least + Math.floor(Math.random() * (more + 1));
  const down = fall ? 0.62 : 1;
  switch (throat) {
    case 'grunt': {
      if (fall) return voiced(ctx, to, t, 0.6, v * 1.3, 'sawtooth', [f * 1.35, f * 1.5, f * 0.6], f * 4.4, 1.2, 21);
      for (let i = some(1, 2), at = t; i > 0; i--, at += rnd(0.17, 0.25)) voiced(ctx, to, at, rnd(0.11, 0.17), v * rnd(0.7, 1), 'sawtooth', [f, f * 1.2, f * 0.85], f * rnd(3.8, 4.6), 1.3, 27);
      return;
    }
    case 'howl':
      // (a yelp that gives out; else a long note that climbs, leans and lets go)
      if (fall) return voiced(ctx, to, t, 0.42, v * 1.1, 'triangle', [f * 1.7, f * 1.9, f * 0.75], f * 2.2, 0.9);
      return voiced(ctx, to, t, rnd(1.05, 1.4), v, 'triangle', [f * 0.8, f * rnd(1.2, 1.36), f * 0.92], f * 1.9, 0.7);
    case 'yip':
      for (let i = fall ? 1 : some(1, 2), at = t; i > 0; i--, at += rnd(0.12, 0.16)) voiced(ctx, to, at, fall ? 0.34 : 0.09, v, 'sawtooth', [f, f * 1.4, f * 0.85 * down], f * 2.6, 1.6);
      return;
    case 'snuffle':
      for (let i = fall ? 2 : some(3, 2), at = t; i > 0; i--, at += rnd(0.09, 0.14)) burst(ctx, w, to, at, fall ? 0.2 : 0.075, v * rnd(0.6, 1), 'bandpass', f * rnd(0.85, 1.2) * down, 0.025, 2.2);
      return;
    case 'bleat':
      return voiced(ctx, to, t, fall ? 0.7 : rnd(0.42, 0.6), v, 'sawtooth', [f * 0.94, f * 1.08, f * 0.9 * down], f * 3.4, 1.7, rnd(8, 10));
    case 'bellow':
      return voiced(ctx, to, t, fall ? 1.1 : rnd(0.75, 1), v, 'sawtooth', [f * 0.8, f * 1.4, f * 1.05 * down], f * 3.6, 1.4, 6);
    case 'caw':
      for (let i = fall ? 1 : some(1, 1), at = t; i > 0; i--, at += rnd(0.24, 0.32)) voiced(ctx, to, at, fall ? 0.4 : 0.17, v * rnd(0.75, 1), 'sawtooth', [f, f * 1.12, f * 0.82 * down], f * 2.5, 1.9, 48);
      return;
    case 'chitter':
      for (let i = 0, n = some(5, 4), at = t; i < n; i++, at += rnd(0.03, 0.045) * (fall ? 1 + 0.16 * i : 1)) burst(ctx, w, to, at, 0.016, v * rnd(0.5, 1) * (fall ? 1 - i / n : 1), 'bandpass', f * rnd(0.88, 1.14) * (fall ? 1 - 0.05 * i : 1), 0.002, 4);
      return;
    case 'croak':
      for (let i = fall ? 1 : some(1, 1), at = t; i > 0; i--, at += rnd(0.26, 0.34)) {
        const secs = fall ? 0.55 : 0.2;
        voiced(ctx, to, at, secs, v, 'triangle', [f, f * 1.18, f * 1.05 * down], f * 2.8, 0.9, 31);
        tone(ctx, to, 'triangle', f * 1.13, f * 1.25 * down, at, secs, v * 0.4, 0.03);
      }
      return;
    case 'hiss':
      return void burst(ctx, w, to, t, fall ? 0.7 : rnd(0.35, 0.55), v, 'bandpass', f * (fall ? 0.75 : 1), 0.12, 1.1);
    case 'moan':
      voiced(ctx, to, t, fall ? 1.5 : rnd(1, 1.35), v, 'triangle', [f * 0.88, f * 1.1, f * 0.8 * down], f * 2.3, 0.8, 4.3);
      return void burst(ctx, w, to, t, 1.1, v * 0.7, 'bandpass', f * 2.9, 0.4, 5);
    case 'squelch':
      for (let i = fall ? 2 : 1, at = t; i > 0; i--, at += 0.14) {
        tone(ctx, to, 'sine', f * (fall ? 2 : 0.9), f * (fall ? 0.7 : 2.1), at, 0.13, v, 0.02);
        burst(ctx, w, to, at, 0.1, v * 0.6, 'lowpass', 620, 0.02);
      }
      return;
    case 'creak':
      return voiced(ctx, to, t, fall ? 0.85 : rnd(0.5, 0.75), v, 'sawtooth', [f, f * 1.55, f * 0.95 * down], 690, 4);
    case 'rumble':
      burst(ctx, w, to, t, fall ? 1 : 0.7, v, 'lowpass', f * 2.6, 0.2);
      for (let i = fall ? 4 : some(1, 1), at = t + 0.1; i > 0; i--, at += rnd(0.12, 0.21)) tone(ctx, to, 'triangle', f * rnd(1.9, 2.5), f * 1.5, at, 0.08, v * rnd(0.4, 0.7), 0.004);
      return;
    case 'mutter': {
      if (fall) return voiced(ctx, to, t, 0.5, v * 1.1, 'sawtooth', [f * 1.35, f * 1.2, f * 0.65], 620, 2.2);
      for (let i = some(2, 2), at = t; i > 0; i--, at += rnd(0.12, 0.2)) voiced(ctx, to, at, rnd(0.09, 0.14), v * rnd(0.6, 1), 'sawtooth', [f * rnd(0.95, 1.15), f * rnd(1, 1.2), f * 0.9], rnd(430, 900), 2.6);
      return;
    }
    case 'cackle':
      for (let i = 0, n = fall ? 2 : some(3, 2), at = t; i < n; i++, at += rnd(0.075, 0.1)) voiced(ctx, to, at, fall ? 0.24 : 0.07, v, 'sawtooth', [f * (1.25 - 0.06 * i), f * (1.4 - 0.08 * i), f * down], f * 3.4, 2.4);
      return;
    case 'chime':
      tone(ctx, to, 'sine', f, f * (fall ? 0.7 : 1.01), t, 0.7, v, 0.09);
      return void tone(ctx, to, 'sine', f * 1.34, f * (fall ? 0.8 : 1.35), t + 0.11, 0.7, v * 0.6, 0.09);
    case 'flutter':
      for (let i = 0, n = some(7, 4), at = t; i < n; i++, at += 0.042 * (fall ? 1 + 0.1 * i : rnd(0.9, 1.1))) burst(ctx, w, to, at, 0.036, v * (0.5 + 0.5 * Math.sin((Math.PI * (i + 1)) / (n + 1))), 'bandpass', f * rnd(0.9, 1.1), 0.01, 1.4);
      return;
    case 'blub':
      for (let i = some(2, 1), at = t; i > 0; i--, at += rnd(0.1, 0.15)) tone(ctx, to, 'sine', f * (fall ? 2 : 1), f * (fall ? 0.8 : 1.9), at, 0.1, v, 0.02);
      return;
    case 'puff':
      burst(ctx, w, to, t, fall ? 0.8 : 0.45, v, 'bandpass', f, 0.09, 0.9);
      return void tone(ctx, to, 'triangle', f * 0.33, f * 0.24, t + 0.05, 0.3, v * 0.5, 0.05);
  }
}
