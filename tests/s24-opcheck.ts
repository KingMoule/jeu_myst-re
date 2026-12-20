// S2.4 test helpers (docs/design/s24-ops.md "Build plan" §5): an op as the realm server takes it, on a solo Game.
// `serverCheck` runs the server's own checks from src/game/ops.ts (shape, `at`/`near`; `solo` ops are never sent),
// `verdict` reads a return value the way the server's ack does (before its toast rule: a 'said' the game did not
// toast becomes 'refused' on the server), `parity` checks that `act` in the solo game is exactly the plain call.
import { expect } from 'vitest';
import type { Game } from '../src/game/game';
import { OPS, act, opArgs, opAt, type OpDef, type OpName } from '../src/game/ops';

/** The op's arguments as the server would take them, or why it would refuse before running it. */
export function serverCheck(g: Game, name: OpName, raw: unknown[]): unknown[] | 'bad' | 'range' | 'solo' {
  const def = OPS[name] as OpDef;
  if (def.solo) return 'solo';
  const a = opArgs(def, raw, g);
  if (!a) return 'bad';
  if (!opAt(def, g)) return 'range';
  return a;
}

/** The server's reading of a return value: `err` null when done, else the op's code, and the game's words if any. */
export function verdict(name: OpName, ret: unknown): { err: string | null; msg?: string } {
  const def = OPS[name] as OpDef;
  if (!def.ok) throw new Error(`${name} has no ok(): every S2.4 op needs one`);
  const err = def.ok(ret);
  const msg = def.msg?.(ret);
  return msg === undefined ? { err } : { err, msg };
}

/**
 * `act(g, name, ...args)` on one Game and `direct(g)` (the panel's old call) on a twin made the same way: the same
 * answer and the same state after (solo must not change).
 */
export function parity(make: () => Game, name: OpName, args: unknown[], direct: (g: Game) => unknown): unknown {
  // One fixed wall clock for both games: `Game.r` is seeded from Date.now, so two games made in different
  // milliseconds rolled different yields now and then (a CI failure on 2026-12-20, harvest parity).
  const real = Date.now;
  Date.now = () => 1_700_000_000_000;
  let a: Game, b: Game, ra: unknown, rb: unknown;
  try {
    a = make();
    b = make();
    ra = (act as (g: Game, op: OpName, ...x: unknown[]) => unknown)(a, name, ...args);
    rb = direct(b);
  } finally {
    Date.now = real;
  }
  expect(JSON.stringify(ra)).toBe(JSON.stringify(rb));
  // (the save's wall-clock stamps differ between two games made a moment apart)
  const flat = (g: Game) => JSON.stringify({ ...g.s, savedAt: 0, player: { ...g.s.player, created: 0 } });
  expect(flat(a)).toBe(flat(b));
  return ra;
}
