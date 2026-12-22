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
