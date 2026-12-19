/**
 * Test workers for this machine right now: vitest's default (cores - 1) minus the cores other processes already keep
 * busy (1-minute load average), at least 1. A shared or busy machine then runs fewer simulation-heavy files at once
 * instead of timing them out. `--maxWorkers=N` on the command line still wins.
 *
 * Windows has no load average (Node reports 0), so there a quarter of the cores is used: several agents often test
 * at once on the owner's PC, and each run taking every core pinned it at 100% (2026-12-19). `HM_TEST_WORKERS=N`
 * overrides both rules.
 */
export function testWorkers(cores: number, load1: number, platform = 'linux', env?: string): number {
  const forced = Number(env);
  if (env && Number.isFinite(forced) && forced >= 1) return Math.floor(forced);
  if (platform === 'win32') return Math.max(1, Math.floor(cores / 4));
  const free = Math.floor(cores - (Number.isFinite(load1) ? Math.max(0, load1) : 0));
  return Math.max(1, Math.min(cores - 1, free));
}
