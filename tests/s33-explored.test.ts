// S3.3a: the explored mask per player on a chunked realm (game.ts worldTick -> exploreHere, realm/explored.ts).
// docs/design/server-s3.md "Build plan S3.3" §3 W1.2. Setup as tests/realm2map.test.ts (harnessState / harnessRealm).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import type { Actor } from '../src/game/actor';
import { EXPLORE_BYTES, EXPLORE_CN, EXPLORE_CHUNK, encodeMask, exploredCount, exploredMask, isExplored } from '../src/game/realm/explored';
import { harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';

const DT = 1 / 30;
const chunkOf = (x: number, y: number) => (Math.floor(y) >> 6) * EXPLORE_CN + (Math.floor(x) >> 6);
const MAX = EXPLORE_CN * EXPLORE_CHUNK;

/** The chunked harness realm, one player (a) in it, the wall clock pinned. */
const harness = () => {
  const s = harnessState('Mapper', 7);
  const g = new Game(s, 7, harnessRealm());
  g.wallClock = () => 1_800_000_000_000;
  return g;
};

/**
 * A walkable tile 110-160 tiles from `g`'s player, scanning +x, -x, +y, -y in that order: the first whose chunk is not
 * yet explored in the GameState's mask.
 */
const farTile = (g: Game): { x: number; y: number } => {
  const bits = exploredMask(g.s);
  const x0 = Math.floor(g.p.x);
  const y0 = Math.floor(g.p.y);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dy] of dirs)
    for (let d = 110; d <= 160; d++) {
      const x = x0 + dx * d;
      const y = y0 + dy * d;
      if (x < 0 || y < 0 || x >= MAX || y >= MAX) continue;
      if (g.world.walkable(x, y) && !isExplored(bits, chunkOf(x, y))) return { x, y };
    }
  throw new Error('no walkable unexplored tile 110-160 tiles from the player');
};

/** The harness with a's first ticks done: a's own mask is there for `farTile` to read. */
const harnessTicked = () => {
  const g = harness();
  tick(g, 3);
  return g;
};

/** A second player on the harness realm, standing on (x, y), with `mine` as their own world. */
const joiner = (g: Game, at: { x: number; y: number }, mine?: Parameters<Game['addActor']>[3]): Actor => {
  const ch = harnessState('Bryn', 7).player;
  ch.x = at.x + 0.5;
  ch.y = at.y + 0.5;
  return g.addActor('bryn', 'p:Bryn', ch, mine);
};

const tick = (g: Game, n = 30) => {
  for (let i = 0; i < n; i++) g.update(DT);
};

describe('S3.3 explored per player', () => {
  it('two players on the harness realm, far apart: after g.update ticks, each one\'s own chunks are explored in their own mask (a: g.s.realm2, b: b.mine.realm2), not the other\'s', () => {
    const g = harnessTicked();
    const a = g.actor;
    const at = farTile(g);
    const b = joiner(g, at);
    expect(b.mine).not.toBe(g.s);
    expect(a.mine).toBe(g.s);
    expect(b.mine.realm2).toBeUndefined();
    const aChunk = chunkOf(g.p.x, g.p.y);
    const bChunk = chunkOf(at.x, at.y);
    expect(bChunk).not.toBe(aChunk);
    tick(g);
    const aBits = exploredMask(g.s);
    const bBits = exploredMask(b.mine);
    // each one's own chunk is in their own mask, in the field of their own world
    expect(isExplored(aBits, aChunk)).toBe(true);
    expect(isExplored(bBits, bChunk)).toBe(true);
    expect(g.s.realm2?.explored).toBeTruthy();
    expect(b.mine.realm2?.explored).toBeTruthy();
    expect(exploredCount(aBits)).toBeGreaterThanOrEqual(1);
    expect(exploredCount(bBits)).toBeGreaterThanOrEqual(1);
    // and not the other's
    expect(isExplored(aBits, bChunk)).toBe(false);
    expect(isExplored(bBits, aChunk)).toBe(false);
    expect(b.mine.realm2?.explored).not.toBe(g.s.realm2?.explored);
  }, 60_000);

  it('a joiner with a saved mask (b.mine = { realm2: { explored } }) keeps it and adds to it; the GameState\'s mask never gets b\'s chunks', () => {
    const g = harnessTicked();
    const at = farTile(g);
    const bChunk = chunkOf(at.x, at.y);
    // a saved memory: two chunks far from both players (the realm's far corner)
    const saved = [31 * EXPLORE_CN + 30, 31 * EXPLORE_CN + 31];
    const bits = new Uint8Array(EXPLORE_BYTES);
    for (const id of saved) bits[id >> 3] |= 1 << (id & 7);
    const explored = encodeMask(bits);
    const b = joiner(g, at, { realm2: { explored } });
    expect(b.mine.realm2?.explored).toBe(explored);
    expect(exploredCount(exploredMask(b.mine))).toBe(2);
    tick(g);
    const bBits = exploredMask(b.mine);
    // kept, and added to
    for (const id of saved) expect(isExplored(bBits, id)).toBe(true);
    expect(isExplored(bBits, bChunk)).toBe(true);
    expect(exploredCount(bBits)).toBeGreaterThan(2);
    // the GameState's mask has a's chunks only
    const aBits = exploredMask(g.s);
    expect(isExplored(aBits, chunkOf(g.p.x, g.p.y))).toBe(true);
    expect(isExplored(aBits, bChunk)).toBe(false);
    for (const id of saved) expect(isExplored(aBits, id)).toBe(false);
  }, 60_000);

  it('the solo map never writes realm2, for any player (two actors, 300 ticks: g.s.realm2 and b.mine.realm2 both undefined)', () => {
    const g = new Game(newGame('Wick', 3303), 3303);
    const ch = newGame('Bryn', 3303).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    for (let i = 0; i < 300; i++) g.update(0.1);
    expect(g.s.realm2).toBeUndefined();
    expect(b.mine.realm2).toBeUndefined();
  }, 120_000);

  it('a player below the Stair explores nothing (rt.delve set on b: b\'s mask unchanged while a\'s grows)', () => {
    const g = harness();
    const at = farTile(g);
    const b = joiner(g, at);
    const explore = (g as unknown as { exploreHere(): void }).exploreHere;
    b.rt.delve = {} as never;
    g.eachPlayer(explore);
    expect(isExplored(exploredMask(g.s), chunkOf(g.p.x, g.p.y))).toBe(true);
    expect(exploredCount(exploredMask(g.s))).toBeGreaterThanOrEqual(1);
    expect(b.mine.realm2).toBeUndefined();
    expect(exploredCount(exploredMask(b.mine))).toBe(0);
    // back in the world, b explores again
    b.rt.delve = null as never;
    g.eachPlayer(explore);
    expect(isExplored(exploredMask(b.mine), chunkOf(at.x, at.y))).toBe(true);
  }, 60_000);
});
