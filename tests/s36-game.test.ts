// S3.6a (docs/design/server-s3.md "Build plan S3.6"): what the realm host needs of the Game: a keeper who also acts
// between the ticks, a realm with nobody in it, and a keeper nobody knows.
import { describe, expect, it } from 'vitest';
import { KEEPER_REF, everyBelow } from '../src/game/actor';
import { adjustBond } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { addMat } from '../src/game/inventory';
import { festivalGoods, playerOffer } from '../src/game/seasons';
import { ViewEncoder } from '../src/game/realm/wire';
import { openFest } from './s35-kit';

const SEED = 36;
const hosted = () => {
  const g = new Game(newGame('Keeper', SEED), SEED);
  g.restKeeper(g.s.player);
  return g;
};

describe('S3.6a: the keeper at rest', () => {
  it('nobody is in the game, the keeper acts; players come in by addActor and all of them can leave', () => {
    const g = hosted();
    expect([g.roster.length, g.players.size, g.actor === g.keeper, everyBelow(g)]).toEqual([0, 0, true, false]);
    const a = g.addActor('a', 'p:1', newGame('Ann', SEED).player);
    for (let i = 0; i < 100; i++) g.update(1 / 20);
    expect([g.actor === g.keeper, a.ch.stats.playSeconds > 4, g.p.stats.playSeconds]).toEqual([true, true, 0]);
    g.removeActor('a');
    for (let i = 0; i < 100; i++) g.update(1 / 20);
    expect(g.roster.length).toBe(0);
  });

  it('the keeper leaves no trace: no opinion of them, no offering in their name', () => {
    const g = hosted();
    const w = g.s.agents[0] ?? g.sim.addAgent(5);
    const before = JSON.stringify(w.bonds);
    adjustBond(w, KEEPER_REF, 40);
    expect(JSON.stringify(w.bonds)).toBe(before);
    const def = openFest(g);
    const st = g.world.stations.find((s) => !s.site)!;
    [g.p.x, g.p.y] = [st.x + 0.5, st.y + 0.5];
    addMat(g.p.inv, festivalGoods(def)[0], 5);
    const pts = g.s.season!.fest!.pts;
    expect(playerOffer(g).ok).toBe(true);
    expect([g.s.season!.fest!.by, g.s.season!.fest!.pts]).toEqual([{}, pts]);
  });

  it("a view holds its player's own loot and free loot, never another player's", () => {
    const g = hosted();
    const a = g.addActor('a', 'p:1', newGame('Ann', SEED).player);
    const b = g.addActor('b', 'p:2', newGame('Bob', SEED).player);
    const { x, y } = a.ch;
    for (const [who, gold] of [[a, 11], [b, 22]] as const) g.withActor(who, () => g.dropLoot(x, y, null, gold));
    g.dropLoot(x, y, null, 33);
    delete g.loot[g.loot.length - 1].owner; // (free loot)
    const seen = (who: typeof a) => g.withActor(who, () => (new ViewEncoder(g, () => ({})).snap().loot as number[][]).map((l) => l[4]));
    expect([seen(a), seen(b)]).toEqual([[11, 33], [22, 33]]);
  });
});
