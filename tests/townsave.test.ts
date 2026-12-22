// A save from before the hand-drawn town (docs/design/town/layout.md §5, ticket 7): whoever was saved on a tile where a
// house now stands wakes in the open, each on a tile of their own, the same after every restart, and nothing else changes.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { Game } from '../src/game/game';
import { newGame, saveJson } from '../src/game/save';
import { arrivalSpot } from '../src/game/realm/arrival';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { realm2Plan } from '../src/game/realm/plan';
import { CELL_PLOT, townOf } from '../src/game/realm/town';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { oneActs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-townsave-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const CLOCK = 1_800_000_000_000;
const HUB = 'brindlehollow';
const PIDS = ['p1', 'p2'];
/** Adventurers left where they stood, on open ground. */
const LEFT = 3;
const map = buildHarnessWorld(harnessRealm());
const walks = (c: XY) => map.walkable(Math.floor(c.x), Math.floor(c.y));

type XY = { x: number; y: number };
type Doc = Record<string, any>;
const tile = (c: XY) => `${Math.floor(c.x)},${Math.floor(c.y)}`;
const xy = (c: XY): XY => ({ x: c.x, y: c.y });
const rest = (c: object) => ({ ...c, x: 0, y: 0 });

/** The tiles of the town's buildings. */
function houseTiles(): XY[] {
  const town = townOf(HUB)!;
  const hub = realm2Plan(harnessRealm().seed).hub(HUB)!;
  const out: XY[] = [];
  for (let dy = -48; dy <= 48; dy++)
    for (let dx = -48; dx <= 48; dx++) if (town.cell(dx, dy) >= CELL_PLOT) out.push({ x: hub.x + dx + 0.5, y: hub.y + dy + 0.5 });
  return out;
}

interface Run {
  agents: XY[];
  players: XY[];
  /** The realm's half of the state and each character, positions blanked. */
  other: string;
  characters: object[];
  rng: number;
}

/** Start the realm on a copy of a data folder, seat the two players, and tell where everyone is. */
async function load(from: string, to: string, check?: (host: RealmHost, run: Run) => void | Promise<void>): Promise<Run> {
  cpSync(from, to, { recursive: true });
  const storage = await openStorage({ dataDir: to, saveVersionsKeep: 2 });
  const host = oneActs(await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false }));
  try {
    host.game.wallClock = () => CLOCK;
    const chars = [];
    for (const pid of PIDS) chars.push(await host.join(pid));
    const world = JSON.parse(saveJson(host.game.s));
    delete world.player;
    world.agents = world.agents.map(rest);
    const run: Run = {
      agents: host.game.s.agents.map(xy),
      players: chars.map(xy),
      other: JSON.stringify(world),
      characters: chars.map((c) => JSON.parse(JSON.stringify(rest(c)))),
      rng: host.game.r.state,
    };
    await check?.(host, run);
    return run;
  } finally {
    await host.close();
    await storage.close();
  }
}

describe('an old save in the drawn town', () => {
  const open = join(root, 'open'); // everyone on open ground
  const stuck = join(root, 'stuck'); // the same save, most of them inside what is now a house
  let saved: { agents: XY[]; players: XY[] };
  /** The adventurers who keep their open ground in `stuck`. */
  let left: number[];

  beforeAll(async () => {
    let storage = await openStorage({ dataDir: open, saveVersionsKeep: 2 });
    const host = oneActs(await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false, folk: 40 }));
    host.game.wallClock = () => CLOCK;
    await host.join('p1', 'Tester');
    await host.join('p2', 'Second');
    await host.close();
    await storage.close();

    cpSync(open, stuck, { recursive: true });
    storage = await openStorage({ dataDir: stuck, saveVersionsKeep: 2 });
    const houses = houseTiles();
    const realm = (await storage.readDoc<Doc>('realms/realm2/state'))!.doc;
    saved = { agents: realm.world.agents.map(xy), players: [] };
    left = saved.agents.flatMap((c, i) => (walks(c) ? [i] : [])).slice(0, LEFT);
    // (two and three to a tile, as a crowd at an old counter was)
    realm.world.agents.forEach((a: XY, i: number) => left.includes(i) || Object.assign(a, houses[(((i / 3) | 0) * 11) % houses.length]));
    for (const pid of PIDS) {
      const doc = (await storage.readDoc<Doc>(`realms/realm2/players/${pid}`))!.doc;
      saved.players.push(xy(doc.character));
      Object.assign(doc.character, houses[0]);
      if (realm.carry[pid]) Object.assign(realm.carry[pid].character, houses[0]);
      await storage.writeDoc(`realms/realm2/players/${pid}`, doc);
    }
    await storage.writeDoc('realms/realm2/state', realm);
    await storage.close();
  }, 120_000);

  it('moves nobody who stands on open ground', async () => {
    const run = await load(open, join(root, 'a'));
    // (some were saved on the road, between places that walk: they were sent to the start before the town, too)
    const there = saved.agents.flatMap((c, i) => (walks(c) ? [i] : []));
    expect(there.length).toBeGreaterThan(20);
    expect(there.map((i) => run.agents[i])).toEqual(there.map((i) => saved.agents[i]));
    expect(saved.players.every(walks)).toBe(true);
    expect(run.players).toEqual(saved.players);
  }, 60_000);

  it('wakes the others on walkable ground reached from the start, no two on one tile, nothing else changed', async () => {
    const before = await load(open, join(root, 'b'));
    const after = await load(stuck, join(root, 'c'), async (host, run) => {
      const w = host.world;
      const moved = [...run.agents.filter((_, i) => !left.includes(i)), ...run.players];
      const all = [...run.agents, ...run.players].map(tile);
      for (const c of moved) {
        const [x, y] = [Math.floor(c.x), Math.floor(c.y)];
        expect(w.walkable(x, y), tile(c)).toBe(true);
        expect(w.findPath(Math.floor(w.startAt.x), Math.floor(w.startAt.y), x, y), tile(c)).not.toBeNull();
        expect(all.filter((t) => t === tile(c)), tile(c)).toHaveLength(1);
      }
      // a new character still starts at the start
      const fresh = await host.join('p3', 'Third');
      expect(xy(fresh)).toEqual(xy(w.startAt));
    });
    expect(after.agents.length).toBeGreaterThanOrEqual(40);
    expect(left).toHaveLength(LEFT);
    expect(left.map((i) => after.agents[i])).toEqual(left.map((i) => saved.agents[i]));
    // spread over the town, not heaped at one point
    expect(new Set(after.agents.filter((_, i) => !left.includes(i)).map((c) => `${(c.x / 8) | 0},${(c.y / 8) | 0}`)).size).toBeGreaterThan(5);
    expect(after.other).toBe(before.other);
    expect(after.characters).toEqual(before.characters);
    expect(after.rng).toBe(before.rng);
  }, 60_000);

  it('chooses the same at every restart', async () => {
    const one = await load(stuck, join(root, 'd'));
    const two = await load(stuck, join(root, 'e'));
    expect(two.agents).toEqual(one.agents);
    expect(two.players).toEqual(one.players);
  }, 60_000);
});

describe('arrivalSpot', () => {
  it('is the start where no town is drawn', () => {
    const world = buildHarnessWorld(harnessRealm(), 'hollin_cross');
    expect(arrivalSpot(world, 'p1')).toEqual(xy(world.startAt));
  });

  it('leaves solo as it was', () => {
    const s = newGame('Wayfarer', 7);
    const g = new Game(s, 7);
    const agents = s.agents.length;
    s.player.x = s.player.y = 0.5;
    for (const a of s.agents) a.x = a.y = 0.5;
    const again = new Game(s, 7);
    const home = { x: TOWN_X + 0.5, y: TOWN_Y + 0.5 };
    expect(again.world.walkable(0, 0)).toBe(false);
    expect(agents).toBe(g.s.agents.length);
    expect(xy(s.player)).toEqual(home);
    for (const a of s.agents) expect(xy(a)).toEqual(home);
    expect(arrivalSpot(again.world, 'p1')).toEqual(home);
  });
});
