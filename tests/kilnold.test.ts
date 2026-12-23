// The opening of Kilncraft (docs/design/skills-next.md, ticket 3.4) on what players already have: a solo save and a
// realm, both written by builds that had never heard of it. Nothing is lost, the skill stands at level 1, and the kiln
// and the clay are there without a new realm.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LATE_IDS } from '../src/data/aims';
import { MAT } from '../src/data/items';
import { SKILLS } from '../src/data/skills';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { clayCut } from '../src/game/kiln';
import { act, opAt, OPS } from '../src/game/ops';
import { migrate, unpackSave } from '../src/game/save';
import { totalLevel, type PlayerState } from '../src/game/state';
import type { GameWorld } from '../src/game/worldlike';
import { layOut, open, WICK } from './s36-kit';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const soloV1 = () => JSON.parse(unpackSave(fixture('save-v1-quests')));
const cuts = (w: GameWorld) => w.nodes.map((n) => clayCut(w, n)).filter((c) => !!c);
/** A character's own things. */
const own = (p: PlayerState) => JSON.parse(JSON.stringify([p.name, p.gold, p.inv, p.stash, p.equip, p.goalsDone, p.stats]));
/** Every number of a tree is a number (JSON writes NaN as null). */
const sound = (o: Record<string, number>) => Object.values(o).every((v) => Number.isFinite(v));

/** At a kiln, with goods for one flask: a batch banked and nothing else touched. */
function banks(g: Game) {
  const free = g.p.inv.findIndex((e) => !e);
  expect(free, 'room in the bags').toBeGreaterThanOrEqual(0);
  const [clay, logs] = [countMat(g.p.inv, 'clay_red'), countMat(g.p.inv, 'log_pine')];
  addMat(g.p.inv, 'clay_red', 8);
  addMat(g.p.inv, 'log_pine', 20);
  expect(opAt(OPS.kilnBank, g)).toBe(true);
  expect(act(g, 'kilnBank', 'ware_flask')).toBe('ok');
  expect(countMat(g.p.inv, 'clay_red')).toBe(clay);
  expect(countMat(g.p.inv, 'log_pine')).toBeLessThan(logs + 20);
  expect(g.p.kiln!.b).toHaveLength(1);
}

describe('a solo save from before Kilncraft', () => {
  it('keeps everything, and has the skill at level 1', () => {
    const old = soloV1();
    expect('kilncraft' in old.player.xp).toBe(false);
    const s = migrate(soloV1());
    for (const [k, v] of Object.entries(old.player.xp)) expect(s.player.xp[k as 'combat'], k).toBe(v);
    expect(s.player.xp.kilncraft).toBe(0);
    expect(s.player.gold).toBe(old.player.gold);
    expect(s.player.equip).toEqual(old.player.equip);
    expect(s.player.inv.filter(Boolean)).toEqual(old.player.inv.filter(Boolean));
    expect(s.player.stash.filter(Boolean)).toEqual(old.player.stash.filter(Boolean));
    expect(s.player.goalsDone).toEqual(old.player.goalsDone);
    expect(s.agents.map((a) => [a.id, a.gold])).toEqual(old.agents.map((a: { id: string; gold: number }) => [a.id, a.gold]));
    for (const a of s.agents) for (const id of LATE_IDS) expect(a.beliefs[id], id).toBe(MAT[id].baseValue);
    const before = totalLevel(s.player.xp);
    const { kilncraft: _, ...rest } = s.player.xp;
    expect(totalLevel(rest as typeof s.player.xp)).toBe(before);
    const g = new Game(s);
    expect(g.level('kilncraft')).toBe(1);
    expect(SKILLS.some((k) => k.id === 'kilncraft')).toBe(true);
  });

  it('works the kiln and saves it, and a day away leaves no broken number', () => {
    const g = new Game(migrate(soloV1()));
    expect(cuts(g.world).length).toBeGreaterThan(0);
    const yard = g.world.station('yard');
    [g.p.x, g.p.y] = [yard.x + 0.5, yard.y + 0.5];
    g.p.inv.fill(null);
    banks(g);
    const again = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(own(again.player)).toEqual(own(g.p));
    expect(again.player.kiln).toEqual(g.p.kiln);
    const h = new Game(again);
    h.sim.catchUp(24 * 3600);
    for (const a of h.s.agents) expect(sound(a.beliefs) && sound(a.bag) && a.gold >= 0, a.name).toBe(true);
  }, 120_000);
});

describe('a realm from before Kilncraft', () => {
  const dirs: string[] = [];
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

  it.each(['realm-v0215', 'realm-b1'])('%s opens as the same realm, with the kiln in the town and clay on the banks', async (file) => {
    const home = mkdtempSync(join(tmpdir(), 'hm-kilnold-'));
    dirs.push(home);
    const docs = fixture(file);
    const was = docs.players[WICK].character;
    expect('kilncraft' in was.xp).toBe(false);
    await layOut(home, docs);
    let o = await open(home);
    // the realm itself: its seed, clock, people and market are the ones it had
    const s = o.host.game.s;
    expect([s.seed, s.time]).toEqual([docs.state.world.seed, docs.state.world.time]);
    expect(s.agents.map((a) => a.id)).toEqual(docs.state.world.agents.map((a: { id: string }) => a.id));
    expect(s.market.orders.map((x) => x.id)).toEqual(docs.state.world.market.orders.map((x: { id: number }) => x.id));
    for (const a of s.agents) for (const id of LATE_IDS) expect(a.beliefs[id], id).toBe(MAT[id].baseValue);

    const ch = await o.host.join(WICK);
    for (const [k, v] of Object.entries(was.xp)) expect(ch.xp[k as 'combat'], k).toBe(v);
    expect(ch.xp.kilncraft).toBe(0);
    expect(ch.gold).toBe(was.gold);
    expect(ch.inv.filter(Boolean)).toEqual(was.inv.filter(Boolean));
    expect(ch.stash.filter(Boolean)).toEqual(was.stash.filter(Boolean));
    expect(ch.equip).toEqual(was.equip);

    const town = o.host.world.towns![0];
    [ch.x, ch.y] = [town.x + 0.5, town.y + 0.5];
    for (let i = 0; i < 40; i++) o.host.tick();
    const kiln = o.host.world.stationNear('kiln', ch.x, ch.y)!;
    expect(kiln?.name).toBe('Kiln');
    expect(cuts(o.host.world as unknown as GameWorld).length).toBeGreaterThan(0);
    [ch.x, ch.y] = [kiln.x + 0.5, kiln.y + 0.5];
    if (!ch.inv.some((e) => !e)) ch.inv[0] = null;
    addMat(ch.inv, 'clay_red', 8);
    addMat(ch.inv, 'log_pine', 20);
    expect(o.host.op(WICK, 'kilnBank', ['ware_flask']).err).toBeNull();
    const shelf = JSON.parse(JSON.stringify(ch.kiln));
    expect(shelf.b).toHaveLength(1);
    expect(o.errors).toEqual([]);
    await o.close();

    o = await open(home);
    const back = await o.host.join(WICK);
    expect(back.kiln).toEqual(shelf);
    expect(back.xp).toEqual(ch.xp);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 120_000);
});
