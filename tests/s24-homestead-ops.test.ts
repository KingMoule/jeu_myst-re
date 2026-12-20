// S2.4 (docs/design/s24-ops.md "Build plan" §1, §5): Thistledown Croft's actions as ops, part 1 (claim, rest, build,
// storehouse, smokehouse, carter). For each op: the server's shape and place checks (`serverCheck`), the server's
// reading of its answers (`verdict`), and solo parity (`act` is exactly the old plain call).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { CLAIM_COST } from '../src/data/homestead';
import { claimCroft } from '../src/game/homestead';
import { act } from '../src/game/ops';
import { parity, serverCheck, verdict } from './s24-opcheck';

const T0 = 1_700_000_000_000;

/** A fresh game, the player at the croft's yard (or left in town), 5000 gold; claimed when asked. */
function croftGame(o: { at?: boolean; claimed?: boolean } = {}): Game {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.wallClock = () => T0;
  const c = g.world.croft!;
  if (o.at !== false) {
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
  }
  g.path = [];
  g.p.gold = 5000;
  if (o.claimed) expect(claimCroft(g)).toBe(true);
  return g;
}

describe('S2.4 homestead ops: the croft', () => {
  // the worked example: copy its shape for every other op
  it('homeClaim: no arguments, only at the croft, done or said; solo act is the plain call', () => {
    const g = croftGame();
    expect(serverCheck(g, 'homeClaim', [])).toEqual([]);
    expect(serverCheck(g, 'homeClaim', [1])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeClaim', [])).toBe('range');
    const gold = g.p.gold;
    expect(act(g, 'homeClaim')).toBe(true);
    expect(g.s.homestead).toBeTruthy();
    expect(g.p.gold).toBe(gold - CLAIM_COST);
    expect(verdict('homeClaim', true)).toEqual({ err: null });
    expect(act(g, 'homeClaim')).toBe(false); // claimed already
    expect(verdict('homeClaim', false)).toEqual({ err: 'said' });
    parity(() => croftGame(), 'homeClaim', [], (x) => claimCroft(x));
  });

  it.todo('homeRest: no arguments, only at the croft; refused before the cottage (said); solo parity with homefire');
  it.todo('homeBuild: only the four structure ids (an unknown id and a number are bad); builds the storehouse; parity with build');
  it.todo('homeUpgrade: only the upgrade ids; refused without its structure (said); parity with buildUpgrade');
  it.todo('homeStoreAll and homeTake: take is (mat, all), null means everything, `constructor` is bad; a stored stack comes back; parity');
  it.todo('homeHang and homeTakeDown: hang takes a material id; refused without a smokehouse (said); parity with hangRack and takeDown');
  it.todo('homeCart: done when the carter sold or listed something, else said; parity with sendToPost');
  it.todo('storeMat and swapWall (S2.3 ops) now need the croft too: range from town');
});
