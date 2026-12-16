/**
 * Test workers for this machine right now: vitest's default (cores - 1) minus the cores other processes already keep
 * busy (1-minute load average), at least 1. A shared or busy machine then runs fewer simulation-heavy files at once
 * instead of timing them out. `--maxWorkers=N` on the command line still wins.
 */
export function testWorkers(cores: number, load1: number): number {
  const free = Math.floor(cores - (Number.isFinite(load1) ? Math.max(0, load1) : 0));
  return Math.max(1, Math.min(cores - 1, free));
}
