/**
 * The Kiln's fire told to the ear (docs/design/skills-next.md §3.1), so that it can be tended without looking. The open
 * window (ui/kiln.ts) hands each fire it draws to `KilnCues.hear`; what is said:
 *  - each second, the fire's breath, brighter the hotter it is (sfx.ts `kilnFire`). In the ware's colour a soft low note is
 *    in it: level while the fire holds, falling when it is about to sink out, rising when it is about to climb out. No note:
 *    outside the colour, bare when it is too cold, spitting when it is too hot;
 *  - once, as it happens: the log has burnt down, another may be thrown (`kilnfall`); the ware rings (`kilndone`).
 * The acts have their own: a batch set or banked, a log thrown, drawn, cleared (game/kiln.ts). As the window, no number.
 */
import type { Fire } from '../game/kilnfire';
import type { SfxKind } from './sfx';

/** The fire's breath: where it stands by the ware's colour. */
export type Burn = 'low' | 'steady' | 'sinking' | 'climbing' | 'high';
export const burnOf = (f: Pick<Fire, 'cue' | 'done'>): Burn | undefined => (f.done ? undefined : f.cue || 'steady');

/** Seconds without a look after which the window was closed meanwhile: what happened then is not told late. */
export const LOOKED_AWAY = 3;

export class KilnCues {
  private ware = '';
  private burning = false;
  private done = false;
  private at = -Infinity;

  /** The fire as it is drawn now (`null`: none), at `t` seconds; plays what has just happened. */
  hear(ware: string, fire: Pick<Fire, 'burning' | 'done' | 'trueFired'> | null, t: number, play: (kind: SfxKind, arg?: boolean) => void): void {
    const same = !!fire && ware === this.ware && t - this.at < LOOKED_AWAY;
    // (one that rang while nobody looked says so as the window opens: it waits to be drawn)
    if (fire?.done && !(same && this.done)) play('kilndone', fire.trueFired);
    else if (same && this.burning && !fire.burning && !fire.done) play('kilnfall');
    this.ware = fire ? ware : '';
    this.burning = !!fire?.burning;
    this.done = !!fire?.done;
    this.at = t;
  }
}
