// S3.6a (docs/design/server-s3.md "Build plan S3.6"): what a player's client is sent, with two players in the realm
// (`maxPlayers: 2`): their own half of the world and the realm's in the solo shape, themselves as `player`, and never
// another player's mail, standing, commissions, loot or words. (One player's whole wire: tests/server-s36-pins.test.ts.)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeItem } from '../src/game/loot';
import { RNG } from '../src/core/rng';
import type { RealmHost } from '../server/realm';
import { asPlayer } from '../server/viewer';
import { BRYN, WICK, as, layOut, open, v1, viewer, type Opened } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-s36v-'));
let o: Opened;
let host: RealmHost;
beforeAll(async () => {
  await layOut(root, v1());
  o = await open(root, { maxPlayers: 2 });
  host = o.host;
  await host.join(WICK);
  await host.join(BRYN);
}, 60_000);
afterAll(async () => {
  await o.close();
  rmSync(root, { recursive: true, force: true });
});
const mirror = (pid: string) => JSON.parse(JSON.stringify(host.mirrorState(pid))) as Record<string, any>;

describe("S3.6a: a player's view", () => {
  it('asPlayer: their ref, alone in a string or a key, reads `player`; inside other words, and other refs, it stays', () => {
    const v = { by: { 'p:2': 3, 'p:21': 1 }, own: ['p:2', 'sponsor:p:2', 'sponsor:p:21'], said: 'a p:2 b' };
    expect(asPlayer(v, 'p:2')).toEqual({ by: { player: 3, 'p:21': 1 }, own: ['player', 'sponsor', 'sponsor:p:21'], said: 'a p:2 b' });
    expect(asPlayer(v, 'p:3')).toBe(v); // (nothing of theirs: the same object)
  });

  it('the board, the book and the works: each sees the realm with their own part in it', () => {
    const w = mirror(WICK);
    const b = mirror(BRYN);
    expect([w.contracts.open.length, b.contracts.open.length]).toEqual([2, 1]);
    expect([w.contracts.needs.open.length, b.contracts.needs.open.length]).toEqual([2, 1]);
    expect([w.contracts.rep, b.contracts.rep]).toEqual([v1().state.world.contracts.rep, {}]);
    expect([w.contracts.needs.log[0].you, 'you' in b.contracts.needs.log[0]]).toEqual([true, false]);
    expect([w.contracts.gathering.repGiven, b.contracts.gathering.repGiven]).toEqual([12, undefined]);
    expect([w.market.mailbox.gold, b.market.mailbox.gold]).toEqual([55, 0]);
    expect([w.market.orders, b.market.orders].map((l) => l.map((x: any) => x.owner))).toEqual([
      ['player', 'player', 'sponsor', 'a1'],
      ['p:2', 'p:2', 'sponsor:p:2', 'a1'],
    ]);
    expect([w.season.keepsakes, b.season.keepsakes, w.season.fest.warm, b.season.fest.warm]).toEqual([2, undefined, 2, undefined]);
    const works = (pid: string) => host.siteState(pid).works as { mine: Record<string, number>; marks: Record<string, [string, number][]> };
    expect([Object.values(works(WICK).mine), Object.values(works(BRYN).mine)]).toEqual([[20], []]);
    expect(Object.values(works(BRYN).marks)[0]).toEqual([['Odo', 20], ['Wick', 20], ['Mara', 10]]);
    expect(Object.values(works(WICK).marks)[0]).toEqual([['Odo', 20], ['Mara', 10]]);
  });

  it("nothing of another player's own is in any message: marked words stay out", () => {
    const g = host.game;
    as(host, WICK, () => {
      g.actor.mine.mailbox!.items.push(Object.assign(makeItem(new RNG(1), 'sword', 1, 1, 0), { uid: 'SECRET_1' }));
      g.actor.mine.realm2 = { explored: 'SECRET_2' };
      g.dropLoot(g.p.x + 0.2, g.p.y, { kind: 'item', item: Object.assign(makeItem(new RNG(2), 'bow', 1, 1, 0), { uid: 'SECRET_3' }) }, 0);
      g.toast('SECRET_4');
    });
    g.s.market.away = { 'p:9': { gold: 1, mats: {}, items: [], sales: 0, notes: ['SECRET_5'] } };
    const at = as(host, WICK, () => [g.p.x, g.p.y]);
    as(host, BRYN, () => ([g.p.x, g.p.y] = at));
    const v = viewer(host, BRYN);
    const sent = [v.snap()];
    for (let i = 0; i < 30; i++) sent.push(v.frame());
    expect((JSON.stringify(sent).match(/SECRET_./g) ?? [])).toEqual([]);
    delete g.s.market.away;
  });

  it('a view changes nothing: the realm and both characters are the same after every kind of look', () => {
    const all = () => JSON.stringify([host.realmDoc(), as(host, WICK, (g) => [g.p, g.actor.mine]), as(host, BRYN, (g) => [g.p, g.actor.mine])]);
    const before = all();
    for (const pid of [WICK, BRYN]) mirror(pid), JSON.stringify(host.siteState(pid)), viewer(host, pid).snap();
    expect(all()).toBe(before);
  });
});
