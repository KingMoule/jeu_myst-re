// The season's work (docs/design/works2.md): what the skeleton promises. The save (test 9 of the plan: without the fields, with
// broken ones, there and back), what a realm's page is told, a solo world brought to a realm, the site in both worlds, the
// goods, and the switch off. The rules: seasonwork.test.ts; the crew: raising.test.ts; the realm: seasonwork-realm.test.ts.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { SEASONS } from '../src/data/seasons';
import { LINE_GOODS, SEASON_GOODS, SEASON_WORK, SEASON_WORKS, lineOf, seasonGood, seasonWorkDef } from '../src/data/seasonwork';
import { SEASON_CHAT, SEASON_SAID, SEASON_WORK_DESC, seasonLine, type SeasonChatKey } from '../src/data/seasonworktext';
import { Game } from '../src/game/game';
import { beginRaising, raising } from '../src/game/raising';
import { RealmGameWorld, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { nextDusk } from '../src/game/realm/duskcrew';
import { WORLD_SEED, migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import { seasonWire, type SeasonOwnWork, type SeasonWorkSave } from '../src/game/seasonsave';
import { ensureOwnWorks, ensureWorks, type WorksSave } from '../src/game/works';
import { atSeasonSite, nearSeasonWork, seasonSite, seasonSiteUnder, waystoneSite } from '../src/game/worksite';
import { workSites } from '../src/render/workstages';
import { migratePlayerDoc, pickHeir, splitV1 } from '../server/realmdocs';
import { BRYN, WICK, as, layOut, open, v1 } from './s36-kit';
import { fresh } from './s33b-kit';

const NOW = 900_000;
const good = (): SeasonWorkSave => ({
  idx: 5,
  at: NOW - 60,
  pts: [120.5, 60, 0, 300],
  ready: 2,
  raised: 1,
  chest: 740,
  next: NOW + 3000,
  lastRaise: NOW - 9000,
  last: 'Mara',
  called: ['p:2', 'p:3'],
  raise: { at: NOW - 30, until: NOW + 210, crew: ['a1', 'a7'], ropes: ['p:4'] },
});
const own = (): SeasonOwnWork => ({ idx: 5, marks: 31, ribbon: 1, ribbons: { cinderwane: [2, 1], sapwake: [1, 0] } });
const text = (v: unknown) => JSON.stringify(v);
/** A solo state at NOW with `works` in it, as from disk. */
function loaded(works: unknown) {
  const s = newGame('Wick', 11);
  s.time = NOW;
  (s as unknown as Record<string, unknown>).works = works;
  return migrate(JSON.parse(text(s)));
}
const base = (): WorksSave => ({ laid: {}, marks: {}, mine: {}, done: {} } as unknown as WorksSave);

describe('the save', () => {
  it('there and back it is the same text, wherever the fields stand', () => {
    const w = { season: good(), ...base(), crowns: [1, 4], own: own(), owed: [['p:9', 4, 10]] };
    const s = loaded(w);
    expect(text(s.works!.season)).toBe(text(good()));
    expect(text(s.works!.own)).toBe(text(own()));
    expect(s.works!.crowns).toEqual([1, 4]);
    expect(s.works!.owed).toEqual([['p:9', 4, 10]]);
    const once = saveJson(s);
    expect(saveJson(migrate(JSON.parse(once)))).toBe(once);
  });

  it('a save without the fields gains none, live or away', () => {
    const s = loaded(base());
    expect(text(s.works)).not.toMatch(/season|crowns|own|owed/);
    expect(loaded(undefined).works?.season).toBeUndefined();
  });

  it('broken fields are mended or left out, and nothing else is lost', () => {
    for (const bad of [null, 3, 'x', [], {}, { idx: -1 }, { idx: 1.5 }, { idx: '5' }]) expect(loaded({ ...base(), season: bad }).works!.season, text(bad)).toBeUndefined();
    const m = loaded({
      ...base(),
      season: { idx: 5, at: NOW + 1e6, pts: [-3, 9999, 'x'], ready: 0, raised: 9, chest: -1, next: 1e12, lastRaise: 1e12, last: 'x'.repeat(90), by: 7, called: ['a1', 'p:2', 'p:2', 4], raise: { at: 1, until: 0 } },
      crowns: [3, 'x', -1, 4],
      own: { idx: 5, marks: -4, ribbon: 7, ribbons: { cinderwane: [1, 5], nowhere: [3, 3], sapwake: 'x', __proto__x: [1, 1] } },
      owed: [['a1', 1, 1], ['p:2', 5, 10], 'x', ['p:3', 5, -1]],
    }).works!;
    expect(m.season).toEqual({ idx: 5, at: NOW, pts: [0, 300, 0, 0], ready: 3, raised: 3, chest: 0, next: NOW + 4 * 3600, lastRaise: NOW, last: 'x'.repeat(24), called: ['p:2'] });
    expect(m.crowns).toEqual([3, 4]);
    expect(m.own).toEqual({ idx: 5, marks: 0, ribbons: { cinderwane: [1, 1] } });
    expect(m.owed).toEqual([['p:2', 5, 10]]);
    expect(loaded({ ...base(), crowns: Array.from({ length: 50 }, (_, i) => i) }).works!.crowns).toHaveLength(20);
  });

  it("another player's own part is kept in their own world", () => {
    const w = { works: { mine: { wk_brindle_way: 3 }, own: own() } } as Parameters<typeof ensureOwnWorks>[0];
    ensureOwnWorks(w);
    expect(text(w.works!.own)).toBe(text(own()));
    const none = { works: { mine: {}, own: 'x' } } as unknown as Parameters<typeof ensureOwnWorks>[0];
    ensureOwnWorks(none);
    expect(none.works).toEqual({ mine: {} });
  });

  it('a recorded save from before it (the one of the solo pins) gains no field on load, and plays on, away and live', () => {
    const packed: string = JSON.parse(readFileSync(new URL('./fixtures/save-v1-quests.json', import.meta.url), 'utf8'));
    const s = migrate(JSON.parse(unpackSave(packed)));
    expect(text(s.works ?? {})).not.toMatch(/"(season|crowns|own|owed)"/);
    const g = new Game(s, WORLD_SEED);
    g.sim.catchUp(3600);
    for (let i = 0; i < 40; i++) g.update(0.5);
    const once = saveJson(g.s);
    expect(saveJson(migrate(JSON.parse(once)))).toBe(once);
  });
});

describe('the realm', () => {
  it("no other player's ref is told, and theirs reads as the page's own", () => {
    const w = { ...good(), raise: { ...good().raise!, crew: ['a1', 'p:8'], ropes: ['p:3', 'p:4'] } };
    const told = seasonWire(w, 'p:2');
    expect(text(told)).not.toContain('p:');
    expect([told.called, told.raise!.ropes, told.raise!.crew]).toEqual([['player'], [], ['a1']]);
    expect([seasonWire(w, 'p:4').called, seasonWire(w, 'p:4').raise!.ropes]).toEqual([undefined, ['player']]);
    expect(w.called).toEqual(['p:2', 'p:3']); // (the realm's own is untouched)
  });

  it("the host's own view of it: each their marks, nobody what is owed", async () => {
    const root = mkdtempSync(join(tmpdir(), 'hm-sw-'));
    await layOut(root, v1());
    const o = await open(root, { maxPlayers: 2 });
    try {
      await o.host.join(WICK);
      await o.host.join(BRYN);
      const refs = [WICK, BRYN].map((pid) => as(o.host, pid, (g) => ((g.actor.mine.works ??= { mine: {} }).own = { ...own(), marks: pid === WICK ? 7 : 8 }, g.actor.ref)));
      const works = ensureWorks(o.host.game.s);
      works.season = { ...good(), called: [...refs, 'p:77'], raise: undefined };
      works.owed = [['p:77', 5, 10]];
      const told = [WICK, BRYN].map((pid) => (o.host.siteState(pid) as { works: WorksSave }).works);
      expect(told.map((w) => w.own!.marks)).toEqual([7, 8]);
      expect(told.map((w) => w.season!.called)).toEqual([['player'], ['player']]);
      for (const w of told) expect([w.owed, text(w).includes('p:')]).toEqual([undefined, false]);
    } finally {
      await o.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  it('a solo world brought to a realm: their marks go with them, its own work and crowns do not', () => {
    const docs = v1();
    docs.state.world.works = { ...docs.state.world.works, season: good(), crowns: [4], own: own(), owed: [['p:9', 4, 10]] };
    const heir = pickHeir(Object.entries(docs.players).map(([pid, d]) => migratePlayerDoc(d, pid)))!;
    heir.n = 2;
    splitV1(docs.state.world, heir);
    expect((heir.world as { works: WorksSave }).works.own).toEqual(own());
    expect(Object.keys(docs.state.world.works)).toEqual(expect.not.arrayContaining(['season', 'crowns', 'own', 'owed']));
  });

  it('the next Dusk is ahead, a day away at most, and draws nearer', () => {
    const g = fresh();
    g.wallClock = () => 1_800_000_000_000;
    const a = nextDusk(g);
    g.wallClock = () => 1_800_000_001_000;
    expect(a).toBeGreaterThan(1);
    expect(a - nextDusk(g)).toBeCloseTo(1, 3);
  });
});

describe('the site', () => {
  const clear = (w: Game['world'], x: number, y: number, wide: number) => {
    for (let dy = -1; dy <= 0; dy++) for (let dx = -wide; dx <= wide; dx++) expect(w.walkable(x + dx, y + dy), `${dx},${dy}`).toBe(true);
  };

  it("solo: near the Yard, clear all around, off the Waystone (found where the renderer draws it), and it can be walked to", () => {
    const g = new Game(newGame('Wick', 7), WORLD_SEED);
    const at = seasonSite(g)!;
    const yard = g.world.stations.find((s) => s.id === 'yard')!;
    const way = workSites(g.world).find((s) => s.id === 'wk_brindle_way')!;
    expect(waystoneSite(g.world)).toEqual({ x: way.x, y: way.y });
    expect(Math.hypot(at.x - yard.x, at.y - yard.y)).toBeLessThan(14);
    clear(g.world, at.x, at.y, 2);
    expect(Math.abs(at.x - way.x) > 1 || Math.abs(at.y - way.y) > 1).toBe(true);
    expect(g.world.findPath(yard.x, yard.y + 1, at.x, at.y)).toBeTruthy();
    expect(seasonSite(g)).toBe(at);
    // (a click finds it only while a work stands)
    expect(seasonSiteUnder(g, at.x, at.y)).toBeNull();
    ensureWorks(g.s).season = good();
    expect(seasonSiteUnder(g, at.x + 1, at.y - 1)).toBe(at);
    expect(seasonSiteUnder(g, at.x + 2, at.y)).toBeNull();
    [g.p.x, g.p.y] = [at.x + 0.5, at.y + 1.5];
    expect([atSeasonSite(g), nearSeasonWork(g)]).toEqual([true, true]);
  });

  it("a click on it walks there and opens the Yard's window, which holds: that window's range is the site's too, and only while a work stands", () => {
    const g = new Game(newGame('Wick', 7), WORLD_SEED);
    const at = seasonSite(g)!;
    const near = () => g.nearStation('yard', 4.5);
    [g.p.x, g.p.y] = [at.x + 4.5, at.y + 0.5];
    const door = g.world.stations.find((s) => s.id === 'yard')!;
    expect(Math.hypot(g.p.x - door.x - 0.5, g.p.y - door.y - 0.5)).toBeGreaterThan(4.5);
    expect(near()).toBe(false);
    ensureWorks(g.s).season = good();
    g.monsters.length = 0;
    g.clickWorld(at.x + 0.5, at.y + 0.5);
    for (let i = 0; i < 100 && !g.openStation; i++) g.update(0.1);
    expect(g.openStation?.id).toBe('yard');
    expect(near()).toBe(true);
    expect(g.nearStation('forge', 4.5)).toBe(false);
    delete g.s.works!.season;
    [g.p.x, g.p.y] = [at.x + 0.5, at.y + 0.5];
    expect(near()).toBe(Math.hypot(at.x - door.x, at.y - door.y) <= 4.5);
  });

  it("realm: on open ground of the residents' town, clear of its services and of the Waystone", () => {
    const cfg = harnessRealm();
    const w: RealmGameWorld = buildHarnessWorld(cfg);
    const g = new Game(harnessState('Probe', 7), 7, cfg, w);
    const at = seasonSite(g)!;
    w.follow(at.x, at.y, Infinity);
    clear(w, at.x, at.y, 1);
    for (const s of w.stations) expect(at.x + 1 >= s.bx && at.x - 1 < s.bx + s.w && at.y >= s.by && at.y - 1 <= s.by + s.h, s.id).toBe(false);
    const way = workSites(w).find((s) => s.id === 'wk_brindle_way');
    if (way) expect(Math.abs(at.x - way.x) > 1 || Math.abs(at.y - way.y) > 1).toBe(true);
  }, 60_000);
});

describe('the data', () => {
  it('four works, one a season in their order, each good on one line and real', () => {
    expect(SEASON_WORKS.map((d) => d.season)).toEqual(SEASONS.map((s) => s.id));
    expect([seasonWorkDef(5).id, seasonWorkDef(-1).id]).toEqual(['tw_cinder_stack', 'tw_long_tent']);
    for (const good of SEASON_GOODS) expect(MAT[good.id], good.id).toBeTruthy();
    const all = Object.values(LINE_GOODS).flatMap((l) => [...l.raw.flat(), ...l.made.flat()]);
    expect(new Set(all).size).toBe(all.length);
    expect([seasonGood('log_pine')!.pts, seasonGood('bar_star')!.pts, seasonGood('blk_slate')!.pts, seasonGood('__proto__')]).toEqual([1, 16, 4, undefined]);
    expect([lineOf(seasonWorkDef(1), 'st_fenslate'), lineOf(seasonWorkDef(1), 'hide')]).toEqual([0, -1]);
  });

  it('every line has its words, and none says what the realm keeps closed', () => {
    const vars = { n: 3, good: 'Pine Log', work: 'Cinder Stack', gold: 500, player: 'Wick' };
    const lines = (Object.keys(SEASON_CHAT) as SeasonChatKey[]).flatMap((k) => SEASON_CHAT[k].map((_, i) => seasonLine(k, i, vars)));
    for (const d of SEASON_WORKS) lines.push(SEASON_WORK_DESC[d.id], SEASON_SAID.begun(d, true, false), SEASON_SAID.ready(d, 3, 'Mara'), SEASON_SAID.crowned(d, 'Mara'), SEASON_SAID.raised(d, 1));
    for (const l of lines) {
      expect(l).toBeTruthy();
      expect(l).not.toMatch(/\{|undefined/);
      expect(l).not.toMatch(CLOSED_TALK);
    }
  });
});

describe('the crew', () => {
  it('a raising spends the chest, and the names that were down hold its first ropes', () => {
    const g = fresh();
    g.s.time = NOW;
    ensureWorks(g.s).season = { ...good(), raise: undefined };
    beginRaising(g, ['a1'], g.now, g.now + 240);
    const w = g.s.works!.season!;
    expect([w.chest, w.called, w.lastRaise, w.next, raising(g)]).toEqual([0, undefined, g.now, g.now + 4 * 3600, { at: g.now, until: g.now + 240, crew: ['a1'], ropes: ['p:2', 'p:3'] }]);
  });

  it('switched off: a work in the save stands still and is not seen', () => {
    const g = fresh();
    const s = (ensureWorks(g.s).season = good());
    const before = text(s);
    SEASON_WORK.solo = false;
    try {
      expect([raising(g), seasonSite(g), nearSeasonWork(g)]).toEqual([null, null, false]);
      beginRaising(g, [], g.now, g.now + 240);
      g.sim.catchUp(3600);
      expect(text(g.s.works!.season)).toBe(before);
    } finally {
      SEASON_WORK.solo = true;
    }
  });
});
