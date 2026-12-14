import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { CROP } from '../src/data/crops';
import { xpForLevel } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import { addMat, countMat } from '../src/game/inventory';
import { printIssue } from '../src/game/chronicle';
import { agentPickCrop, cropWeights } from '../src/game/farming';
import { agentFillGranary, agentGranaryWant, ensureGranary, fillOrder, makeSeasonalOrder, SEASONAL_CALLS, SEASONAL_HEAD_START, tickGranary } from '../src/game/granary';
import { SEASON_LEN, seasonAt } from '../src/game/seasons';
import { SEASONS } from '../src/data/seasons';

const SEED = 5150;

function atField(g: Game) {
  const f = g.world.station('field');
  g.p.x = f.x + 0.5;
  g.p.y = f.y + 0.5;
  g.path = [];
}

describe('cultivation 3.0', () => {
  it('every season has a call, and its orders are bigger and pay better than regular ones', () => {
    for (const s of SEASONS) {
      const call = SEASONAL_CALLS[s.id];
      expect(call).toBeTruthy();
      for (const x of call.goods) expect(MAT[x.mat]).toBeTruthy();
      // moonbarley, the staple grain, is wanted in every season
      expect(call.goods.some((x) => x.mat === 'crop_moonbarley')).toBe(true);
    }
    for (let k = 0; k < 40; k++) {
      const t = (k % 4) * SEASON_LEN + 100;
      const o = makeSeasonalOrder(new RNG(k), 1, t, 1);
      expect(o.season).toBe(seasonAt(t).idx);
      expect(o.title).toBe(SEASONAL_CALLS[seasonAt(t).def.id].title);
      expect(o.gold).toBeGreaterThanOrEqual(o.qty * MAT[o.mat].baseValue * 2);
      // a beginner is never asked for frostgourd or cinderpepper
      expect(CROP[o.mat]?.level ?? 1).toBeLessThanOrEqual(15);
    }
  });

  it('posts one seasonal call, announces it, and takes it down when the season turns', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.s.time = 1000;
    const b = ensureGranary(g.s);
    const n0 = g.chat.length;
    tickGranary(g, new RNG(1));
    expect(b.seasonal).toBeTruthy();
    expect(b.seasonal!.season).toBe(seasonAt(g.now).idx);
    expect(g.chat.slice(n0).some((c) => c.text.includes('The Granary posts its') && c.text.includes(b.seasonal!.title!))).toBe(true);
    expect(b.log!.some((n) => n.kind === 'post' && n.title === b.seasonal!.title)).toBe(true);
    // only one at a time
    const id = b.seasonal!.id;
    tickGranary(g, new RNG(2));
    expect(b.seasonal!.id).toBe(id);
    expect(b.open.every((o) => o.id !== id)).toBe(true);
    // next season: the old call comes down, a new one goes up soon after
    b.nextSeasonalAt = 10 * SEASON_LEN;
    g.s.time = SEASON_LEN + 10;
    tickGranary(g, new RNG(3));
    expect(b.seasonal ?? null).toBeNull();
    expect(b.nextSeasonalAt).toBe(g.now + 600);
    g.s.time += 601;
    tickGranary(g, new RNG(4));
    expect(b.seasonal!.season).toBe(1);
    // no fresh call in the season's last hours
    b.seasonal = null;
    b.nextSeasonalAt = 0;
    g.s.time = 2 * SEASON_LEN - 3600;
    tickGranary(g, new RNG(5));
    expect(b.seasonal ?? null).toBeNull();
  });

  it('the player answers the call for gold, xp and seeds; the realm hears of it and the Chronicle prints it', () => {
    const g = new Game(newGame('T', SEED), SEED);
    printIssue(g, false); // start a Chronicle period
    g.s.time += 60;
    const b = ensureGranary(g.s);
    b.seasonal = { id: 77, patron: 'the Sapwake millers', mat: 'crop_moonbarley', qty: 15, gold: 500, xp: 1600, seeds: { id: 'seed_moonbarley', qty: 3 }, postedAt: g.now, season: 0, title: 'Seed-Bread for the Saplings' };
    addMat(g.p.inv, 'crop_moonbarley', 15);
    atField(g);
    const gold0 = g.p.gold;
    const in0 = g.s.ledger.goldIn.granary ?? 0;
    const n0 = g.chat.length;
    expect(fillOrder(g, 77)).toBe(true);
    expect(g.p.gold - gold0).toBe(500);
    expect(g.s.ledger.goldIn.granary - in0).toBe(500);
    expect(countMat(g.p.inv, 'crop_moonbarley')).toBe(0);
    expect(countMat(g.p.inv, 'seed_moonbarley')).toBe(3);
    expect(b.seasonal).toBeNull();
    expect(b.seasonalFilled).toBe(1);
    expect(b.nextSeasonalAt).toBeGreaterThan(g.now);
    expect(g.chat.slice(n0).some((c) => c.text.includes('answered the Granary')))
      .toBe(true);
    g.s.time += 60;
    const iss = printIssue(g, false);
    const text = iss.stories.join('\n');
    expect(text).toMatch(/Granary — 1 crop order was filled/);
    expect(text).toContain(`${g.p.name} answered "Seed-Bread for the Saplings"`);
    expect(iss.headline).not.toMatch(/undefined|NaN/);
  });

  it('adventurers answer the call only after the longer head start, and deliver regular orders into the news too', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const b = ensureGranary(g.s);
    b.seasonal = { id: 5, patron: 'the Greyrun ferrymen', mat: 'crop_moonbarley', qty: 12, gold: 400, xp: 900, seeds: { id: 'seed_moonbarley', qty: 2 }, postedAt: g.now, season: seasonAt(g.now).idx, title: 'Mistloaves for the Ferrymen' };
    const a = g.s.agents[0];
    a.bag.crop_moonbarley = 14;
    g.s.time += SEASONAL_HEAD_START - 1;
    expect(agentFillGranary(g, a)).toBeNull();
    g.s.time += 1;
    expect(agentFillGranary(g, a)?.title).toBe('Mistloaves for the Ferrymen');
    expect(a.bag.crop_moonbarley).toBe(2);
    expect(b.log!.at(-1)).toMatchObject({ kind: 'fill', who: a.name, title: 'Mistloaves for the Ferrymen' });
  });

  it('growers hold the crop a call wants; others leave it be', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const b = ensureGranary(g.s);
    b.seasonal = { id: 5, patron: 'x', mat: 'crop_moonbarley', qty: 12, gold: 400, xp: 900, seeds: { id: 'seed_moonbarley', qty: 2 }, postedAt: g.now, season: seasonAt(g.now).idx, title: 'T' };
    const a = g.s.agents[0];
    a.beliefs.crop_moonbarley = 12;
    a.bag.crop_moonbarley = 3;
    // too early: nobody chases it yet
    expect(agentGranaryWant(g, a, 20)).toBeNull();
    g.s.time += SEASONAL_HEAD_START;
    const w = agentGranaryWant(g, a, 20)!;
    expect(w).toMatchObject({ mat: 'crop_moonbarley', qty: 12 });
    expect(w.pay).toBeGreaterThan(12);
    // not a grower of that crop, or none in the bag: no interest
    expect(agentGranaryWant(g, a, 5)).toBeNull();
    a.bag.crop_moonbarley = 0;
    expect(agentGranaryWant(g, a, 20)).toBeNull();
  });

  it('growers leave a cheap crop partly fallow and lean toward the seasonal call', () => {
    const share = (level: number, value: (id: string) => number, id: string, favour?: string) => {
      const ws = cropWeights(level, value, favour);
      return ws.find((x) => x.crop.id === id)!.w / ws.reduce((t, x) => t + x.w, 0);
    };
    const book = (id: string) => MAT[id].baseValue;
    // at book prices, the newest crop they can grow wins most of the rows
    expect(share(20, book, 'crop_moonbarley')).toBeGreaterThan(0.8);
    expect(agentPickCrop(20, book, undefined, 0.5).id).toBe('crop_moonbarley');
    // moonbarley glutted below hearthroot: most growers plant roots instead, a few keep the barley
    const glut = (id: string) => (id === 'crop_moonbarley' ? 6 : 14);
    expect(share(20, glut, 'crop_moonbarley')).toBeLessThan(0.3);
    expect(share(20, glut, 'crop_moonbarley')).toBeGreaterThan(0.05);
    // the seasonal call pulls more rows toward its crop
    expect(share(20, glut, 'crop_moonbarley', 'crop_moonbarley')).toBeGreaterThan(share(20, glut, 'crop_moonbarley'));
    // nothing they cannot grow, and junk values never break the pick
    expect(cropWeights(10, book).map((x) => x.crop.id)).toEqual(['crop_hearthroot']);
    expect(agentPickCrop(20, () => NaN, undefined, 0.3).id).toBe('crop_moonbarley');
  });

  it('old boards (no seasonal fields) load; damaged seasonal fields are repaired', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    old.granary = { open: [{ id: 2, patron: 'p', mat: 'crop_hearthroot', qty: 4, gold: 30, xp: 10, seeds: { id: 'seed_hearthroot', qty: 1 }, postedAt: 0 }], nextId: 3, nextAt: 0, filled: 4, byPlayer: 1 };
    const s = migrate(old);
    expect(s.granary!.open.length).toBe(1);
    expect(s.granary!.seasonal).toBeUndefined();
    const g = new Game(s, SEED);
    tickGranary(g, new RNG(1));
    expect(g.s.granary!.seasonal).toBeTruthy();
    expect(g.s.granary!.seasonal!.id).not.toBe(2);

    const bad: any = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad.granary = { open: [{ id: 2, patron: 'p', mat: 'crop_hearthroot', qty: 4, gold: 30, xp: 10, seeds: { id: 'seed_hearthroot', qty: 1 }, postedAt: 0 }], nextId: 3, nextAt: 0, filled: 0, byPlayer: 0, seasonal: { id: 2, mat: 'crop_moonbarley', qty: 10, gold: 300, postedAt: 0, season: 0, seeds: 'x' }, log: [null, { t: 1, kind: 'fill', mat: 'nope' }, { t: 2, kind: 'fill', who: 'A', mat: 'crop_hearthroot', qty: 4, gold: 30, patron: 'p' }], posted: 'x', nextSeasonalAt: NaN };
    const s2 = migrate(bad);
    const b = s2.granary!;
    expect(b.seasonal!.id).not.toBe(2);
    expect(b.seasonal!.seeds.id).toBe('seed_moonbarley');
    expect(typeof b.seasonal!.title).toBe('string');
    expect(b.log!.length).toBe(1);
    expect(b.posted).toBe(0);
    expect(b.nextSeasonalAt).toBe(0);
    expect(b.nextId).toBeGreaterThan(b.seasonal!.id);
    const bad2: any = JSON.parse(JSON.stringify(newGame('Bad2', SEED)));
    bad2.granary = { open: [], nextId: 1, nextAt: 0, filled: 0, byPlayer: 0, seasonal: { id: 1, mat: 'nope' } };
    expect(migrate(bad2).granary!.seasonal).toBeNull();
  });

  it('offline, adventurers answer seasonal calls and the Chronicle tells of the Granary', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.cultivation = xpForLevel(20);
    printIssue(g, false);
    g.sim.catchUp(24 * 3600);
    const b = ensureGranary(g.s);
    expect(b.seasonalFilled ?? 0).toBeGreaterThan(0);
    expect(b.log!.some((n) => n.kind === 'fill' && n.title && n.who !== g.p.name)).toBe(true);
    const stories = g.s.chronicle!.issues.flatMap((i) => i.stories).join('\n');
    expect(stories).toMatch(/Granary — /);
    expect(stories).not.toMatch(/undefined|NaN/);
  });
});
