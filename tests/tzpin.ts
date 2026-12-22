// The simulation's `onlineTarget` (src/game/sim.ts) reads the player's LOCAL hour, by design: the realm is busier in the
// player's evening. A pinned session with a fixed wall clock therefore plays differently in another time zone (GitHub's
// runners are in UTC). Pinned sessions were recorded in UTC-5: `pinZone()` holds that zone on any machine.
import { vi } from 'vitest';

/** Call after `vi.useFakeTimers` (it replaces `Date`); `vi.restoreAllMocks()` undoes it. */
export function pinZone(offsetHours = -5): void {
  const shifted = (d: Date) => new Date(d.getTime() + offsetHours * 3_600_000);
  vi.spyOn(Date.prototype, 'getHours').mockImplementation(function (this: Date) {
    return shifted(this).getUTCHours();
  });
  vi.spyOn(Date.prototype, 'getMinutes').mockImplementation(function (this: Date) {
    return shifted(this).getUTCMinutes();
  });
}

/** The realm's lines write large numbers with `toLocaleString()`: "1 234" on a French PC, "1,234" on GitHub's. This holds English on any machine. */
export function pinNumbers(): void {
  const real = Number.prototype.toLocaleString;
  vi.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (this: number) {
    return real.call(this, 'en-US');
  });
}

const coarseNum = (x: number) => Number(x.toPrecision(9));
/**
 * JSON for a pin that must hold on every machine: fractions keep 9 significant digits, in numbers and inside strings
 * (the lines a session logs). `Math.pow`, `exp` and `log` may differ in the last bit between Node versions and systems.
 */
export function coarse(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    typeof x === 'number' && !Number.isInteger(x) ? coarseNum(x)
    : typeof x === 'string' ? x.replace(/-?\d+\.\d{7,}(e-?\d+)?/g, (m) => String(coarseNum(Number(m))))
    : x,
  );
}
