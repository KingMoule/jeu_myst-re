// S3.5a: the works, contests, loans and festivals in realm phases with a keeper (docs/design/server-s3.md "Build plan S3.5" §1): nothing
// reads a player by accident. Pattern: tests/s34c-keeper.test.ts (its `watch`).
import { describe, expect, it } from 'vitest';
import { agentLay, laidOn } from '../src/game/works';
import type { Game } from '../src/game/game';
import { withKeeper } from './s33b-kit';
import { inRealm, stock } from './s34-kit';
import { WAY } from './s35-kit';

/** A stack that runs through one of the step's files. */
const CODE = /game[\\/](works|ties|favors|seasons|mail)\.ts/;

/** `fn` with every stray read from those files collected (whole stacks). */
function watch(g: Game, fn: () => void): string[] {
  const bad: string[] = [];
  g.onStray = () => {
    const st = new Error().stack ?? '';
    if (CODE.test(st)) bad.push(st);
  };
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 60;
  try {
    fn();
    return bad;
  } finally {
    Error.stackTraceLimit = limit;
    g.onStray = null;
  }
}

describe('S3.5a realm phases with a keeper', () => {
  // The worked example: one realm act under `watch`, its effect, no stray, nothing in the keeper's own world.
  it('an adventurer\'s blocks go up in a realm phase without a player being read', () => {
    const { g, k } = withKeeper();
    const w = g.s.agents[0];
    stock(w, 0, { blk_field: 20 });
    let laid = 0;
    const bad = watch(g, () => inRealm(g, () => void (laid = agentLay(g, w, 'blk_field', 10, null))));
    expect(laid).toBeGreaterThan(0);
    expect(laidOn(g.s, WAY)).toBe(laid);
    expect(bad).toEqual([]);
    expect(k.mine).toEqual({});
  });

  it.todo('an adventurer finishing a course: both players told once, the keeper nothing, no stray read');
  it.todo('ties.tick for every adventurer online, with rivals and friends of both players: offers land in the players\' own worlds, no stray read');
  it.todo('ties.update through a contest won, one lost, a loan late and one let go: no stray read, coin drift 0');
  it.todo('a season\'s turn, its festival opened, met and closed live: no stray read, each player toasted once');
  it.todo('1200 updates of 0.1 s with two players: no stray read from the five files, the keeper\'s world stays empty');
});
