/**
 * The fire of the Kiln (docs/design/skills-next.md §3.2): whole seconds, no dice, no Game. The page and the server work
 * out the same fire from the same `KilnSave`, so nothing about it is ever sent but the state at the last throw.
 */
import { COLOURS, FUELS, TRUE_OFF, type ColourId, type Ware } from '../data/kiln';
import type { KilnSave } from './state';

/** Thirds of a degree the kiln loses each second. */
const LOSS = 3;
const TOP = 300;

export interface Fire {
  /** Heat in thirds of a degree (0-300). For the paint, the sound and the next start only: never shown as a number. */
  heat: number;
  /** The colour to say: the ware's own wherever the fire is in it, however wide a practised hand has made it. */
  word: ColourId;
  /** '' steady in the colour; 'sinking' / 'climbing' about to leave it; 'low' / 'high' outside it. */
  cue: '' | 'sinking' | 'climbing' | 'high' | 'low';
  /** Seconds held in the colour (`ware.hold` at most), and seconds off it since the first one held, until the ring. */
  held: number;
  off: number;
  /** It has rung: the ware can be drawn. `trueFired` only then. */
  done: boolean;
  trueFired: boolean;
  /** Seconds the last log still burns (0: another may be thrown). */
  burning: number;
}

/** The edges of a ware's colour for a hand of this Kilncraft level, in thirds: practice widens it downwards. */
export function wareEdges(ware: Ware, level: number): readonly [low: number, high: number] {
  const [lo, hi] = COLOURS[ware.colour];
  return [(lo - Math.min(8, Math.max(0, Math.floor((level - ware.level) / 3)))) * 3, hi * 3];
}

/** The word for a heat (thirds) when that ware stands in the fire. */
export function wordAt(ware: Ware, level: number, heat: number): ColourId {
  const [lo, hi] = wareEdges(ware, level);
  if (heat >= lo && heat <= hi) return ware.colour;
  return heat < 40 * 3 ? 'dull' : heat < 56 * 3 ? 'cherry' : heat < 72 * 3 ? 'orange' : heat <= 88 * 3 ? 'straw' : 'white';
}

/**
 * The tended fire at `now` (game time; its whole second counts), after every second from the last throw (`k.at`) up to
 * it. Each second in this order: a log thrown at that second burns already, the kiln loses its degree, the colour is
 * tested. A `now` before `k.at` is `k.at`. Costs the seconds since the throw, at most about 120 of them (a fire left
 * alone is out by then, and the rest is counted at once).
 */
export function fireAt(k: KilnSave, ware: Ware, level: number, now: number): Fire {
  const [lo, hi] = wareEdges(ware, level);
  const fuel = k.f ? FUELS[k.f - 1] : undefined;
  const secs = Math.max(0, Math.floor(now) - k.at);
  let heat = k.h;
  let held = Math.min(ware.hold, k.q ?? 0);
  let off = k.o ?? 0;
  for (let s = 0; s < secs; s++) {
    const lit = !!fuel && s < fuel.secs;
    if (!lit && heat === 0) {
      if (held > 0 && held < ware.hold) off += secs - s;
      break;
    }
    heat = Math.max(0, Math.min(TOP, heat + (lit ? fuel.add : 0) - LOSS));
    if (held >= ware.hold) continue;
    if (heat >= lo && heat <= hi) held++;
    else if (held > 0) off++;
  }
  const burning = fuel ? Math.max(0, fuel.secs - secs) : 0;
  const done = held >= ware.hold;
  const cue = heat < lo ? 'low' : heat > hi ? 'high' : !burning && heat <= lo + 12 ? 'sinking' : burning && heat >= hi - 9 ? 'climbing' : '';
  return { heat, word: wordAt(ware, level, heat), cue, held, off, done, trueFired: done && off <= TRUE_OFF, burning };
}

/**
 * Pine logs it still takes to bring this fire to its ring from `now` on, for a hand that goes by the words: one whenever the
 * fire is under its colour or sinking, none while the last still burns. 0: it rings by itself. The seconds are `fireAt`'s;
 * counted here in one pass, since the goal's marker asks at every frame.
 */
export function logsToRing(k: KilnSave, ware: Ware, level: number, now: number): number {
  const [lo, hi] = wareEdges(ware, level);
  const pine = FUELS[0];
  let { heat, held, burning } = fireAt(k, ware, level, now);
  let add = k.f ? FUELS[k.f - 1].add : 0;
  let logs = 0;
  // (no ware asks for a quarter of 99)
  while (held < ware.hold && logs < 99) {
    if (!burning && heat <= lo + 12) (logs++, (burning = pine.secs), (add = pine.add));
    heat = Math.max(0, Math.min(TOP, heat + (burning ? add : 0) - LOSS));
    if (burning) burning--;
    if (heat >= lo && heat <= hi) held++;
  }
  return logs;
}

/** The pull of the wind on a fire's start (-3 to 3), and the lean of the kiln's smoke. `t`: `g.now`. */
export const kilnWind = (t: number): number => Math.round(2 * Math.sin(t / 37) + Math.sin(t / 13)) || 0;
