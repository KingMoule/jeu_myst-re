// The first firing (goal `fire`) for somebody who has never seen a kiln: they go where the marker points, bring what the
// card counts, and tend by the words. Solo and on the realm's map, with the clock running: the goal is four minutes at most.
import { describe, expect, it } from 'vitest';
import { FIRST_CLAY, FIRST_LOGS, FUELS, WARE, WARES, inPine } from '../src/data/kiln';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { canReach, currentGoal, findTarget, throughGate, type GoalTarget } from '../src/game/goalmarker';
import { GOALS, GOAL_ORDER, goalTally } from '../src/game/goals';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { fireWantsLogs, logsNeeded, logsShort, startHeat, withClay } from '../src/game/kiln';
import { fireAt, logsToRing } from '../src/game/kilnfire';
import { act, opAt, OPS, refusalOf } from '../src/game/ops';
import { markerSpots } from '../src/game/places';
import { markerSpec } from '../src/game/quests';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import type { KilnSave } from '../src/game/state';
import { fireLine } from '../src/ui/kiln';
import { CLOCK } from './s36-kit';

const DT = 0.1;
const fire = GOALS.find((x) => x.id === 'fire')!;

/** Combat 3, every goal before the kiln's done, empty bags but some food. */
function newcomer(g: Game): Game {
  g.wallClock = () => CLOCK;
  for (let i = 0; i < 40; i++) g.update(DT);
  const ids = GOAL_ORDER.map((x) => x.id);
  g.p.goalsDone = ids.slice(0, ids.indexOf('fire'));
  g.p.xp.combat = xpForLevel(3);
  g.p.inv.fill(null);
  addMat(g.p.inv, 'food_minnow', 6);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  expect(currentGoal(g.p.goalsDone, g.chunked)?.id).toBe('fire');
  return g;
}
const solo = (seed = 1122) => newcomer(new Game(newGame('Potter', seed), seed));
function realm(seed = 1122) {
  const cfg = harnessRealm();
  return newcomer(new Game(harnessState('Potter', seed), 7, cfg, buildHarnessWorld(cfg)));
}

/** What the arrow points at, as the page works it out (renderer.ts `updateGoalMarker`). */
function arrow(g: Game): GoalTarget | null {
  const w = g.world;
  const spec = markerSpec(g)?.spec;
  const t = findTarget(spec, { px: g.p.x, py: g.p.y, nodes: w.nodes, stations: w.stations, stationAt: w.stationNear && ((id) => w.stationNear!(id, g.p.x, g.p.y)), monsters: g.monsters, spots: spec && withClay(g, spec, markerSpots(w)), zoneAt: (x, y) => w.zoneAt(x, y), mapW: w.mapW, mapH: w.mapH, reach: (x, y) => canReach(w, x, y) });
  return t && throughGate(t, g.p.x, g.p.y, w.gates, w.inWalls && ((x, y) => w.inWalls!(x, y)));
}

/** A click toward the target, as far as a screen shows. */
function step(g: Game, t: GoalTarget) {
  if (t.dist < 12 && (t.kind === 'node' || t.ref === 'clay')) return void g.clickWorld(t.x, t.y);
  const k = Math.min(1, 12 / Math.max(1, t.dist));
  const cx = Math.floor(g.p.x + (t.x - g.p.x) * k), cy = Math.floor(g.p.y + (t.y - g.p.y) * k);
  for (let r = 0; r < 7; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && g.world.walkable(cx + dx, cy + dy) && g.walkTo(cx + dx, cy + dy)) {
          if (g.path.length && g.path.length < 60) return;
          g.path = [];
        }
  const to = g.world.approachTile(Math.floor(t.x), Math.floor(t.y), g.p.x, g.p.y);
  if (to) g.walkTo(to[0], to[1]);
}

/** Seconds to look about before each new thing the arrow asks for, and to read the kiln's window. */
const LOOK = 4;
const READ = 25;

/** Plays the goal to its end; when each part was over, in seconds, and how low their health fell. */
function play(g: Game) {
  const start = g.now;
  const at: Record<string, number> = {};
  const seen: string[] = [];
  let low = 1;
  let wait = LOOK;
  let was = '';
  while (!g.p.goalsDone.includes('fire')) {
    g.update(DT);
    const secs = g.now - start;
    expect(secs, `${JSON.stringify(at)} ${was}`).toBeLessThan(600);
    low = Math.min(low, g.p.hp / g.stats.maxHp);
    const k = g.p.kiln;
    if (k?.w) {
      at.lit ??= secs;
      const f = fireAt(k, WARE[k.w], g.level('kilncraft'), g.now);
      const said = fireLine(f, k.w);
      if (seen.at(-1) !== said) seen.push(said);
      expect(goalTally(g, fire)).toBe('in the fire');
      if (f.done) expect(act(g, 'kilnDraw')).toBe('ok');
      else if (!f.burning && (f.cue === 'low' || f.cue === 'sinking')) expect(act(g, 'kilnFeed', 'log_pine')).toBe('ok');
      continue;
    }
    const t = arrow(g);
    expect(t).toBeTruthy();
    // (the small world's kiln stands in the Mason's Yard)
    const kiln = t!.ref === 'kiln' || t!.ref === 'yard';
    const key = `${t!.kind}:${t!.ref}`;
    if (key !== was) {
      if (was) at[was] = secs;
      was = key;
      wait = kiln ? 0 : LOOK;
      g.stopAction();
    }
    if (g.action?.type === 'attack' || (wait -= DT) > 0) continue;
    if (kiln && opAt(OPS.kilnSet, g)) {
      at.kiln ??= secs;
      if (secs - at.kiln >= READ) expect(act(g, 'kilnSet', 'ware_flask')).toBe('ok');
      continue;
    }
    if (g.action || g.path.length) continue;
    step(g, t!);
  }
  return { secs: g.now - start, at, low, seen };
}

describe('the first firing', () => {
  for (const [name, make] of [['solo', solo], ['realm', realm]] as const) {
    it(`${name}: where the arrow leads, by the words, in four minutes at most`, () => {
      const r = play(make());
      if (process.env.SAY) console.log(name, JSON.stringify(r));
      expect(Object.keys(r.at).slice(0, 2)).toEqual(['node:tree_pine', 'spot:clay']);
      expect(r.secs).toBeLessThanOrEqual(240);
      expect(r.low, 'nothing on the way is too much for them').toBeGreaterThan(0.5);
      expect(r.seen[0]).toBe('Dull. It wants cherry.');
      expect(r.seen).toContain('Dull, but climbing. It wants cherry.');
    }, 240_000);

    it(`${name}: the card counts both, the arrow asks for the logs first, and again when they run short`, () => {
      const g = make();
      const { inv } = g.p;
      const leads = () => arrow(g)?.ref;
      expect(goalTally(g, fire)).toBe('Logs 0/8 · Clay 0/8');
      expect(leads()).toBe('tree_pine');
      addMat(inv, 'log_pine', FIRST_LOGS);
      expect(goalTally(g, fire)).toBe('Logs 8/8 · Clay 0/8');
      expect(leads()).toBe('clay');
      addMat(inv, 'clay_red', FIRST_CLAY);
      expect(goalTally(g, fire)).toBe('Logs 8/8 · Clay 8/8');
      expect(['kiln', 'yard']).toContain(leads());
      // clay in the bags and no logs (an old save in the middle of the goal): the pines
      removeMat(inv, 'log_pine', FIRST_LOGS);
      expect(leads()).toBe('tree_pine');
      expect(act(g, 'kilnSet', 'ware_flask')).toBe('logs');
      expect(countMat(inv, 'clay_red')).toBe(FIRST_CLAY);
      expect(g.p.kiln?.w ?? '').toBe('');
      expect(refusalOf(g, 'kilnSet', 'logs')).toBe('Too few logs: the fire would go out before the ware is done. Bring 8 Pine Logs.');
      // a fire lit in an old save with no logs left goes on: it waits, the arrow leads to the pines, and to the kiln again
      g.p.kiln = { w: 'ware_flask', at: Math.floor(g.now), h: 66 };
      removeMat(inv, 'clay_red', FIRST_CLAY);
      expect(logsShort(g)).toBe(true);
      expect(leads()).toBe('tree_pine');
      addMat(inv, 'log_pine', FIRST_LOGS);
      expect(logsShort(g)).toBe(false);
      expect(['kiln', 'yard']).toContain(leads());
      const again = newGameFrom(g);
      expect(again).toEqual(g.p.kiln);
      while (!fireAt(g.p.kiln, WARE.ware_flask, 1, g.now).done) {
        const f = fireAt(g.p.kiln!, WARE.ware_flask, 1, g.now);
        if (!f.burning && (f.cue === 'low' || f.cue === 'sinking')) expect(act(g, 'kilnFeed', 'log_pine')).toBe('ok');
        g.update(DT);
      }
      expect(act(g, 'kilnDraw')).toBe('ok');
      expect(fire.check(g)).toBe(true);
    }, 240_000);
  }

  it('solo: no cut is calm for Combat 3, and the arrow leads to none beside a den, wherever they stand', () => {
    const g = solo();
    const home = { x: g.p.x, y: g.p.y };
    for (const [dx, dy] of [[0, 0], [25, 0], [-25, 0], [0, 25], [0, -25], [40, 0], [-40, 0], [0, 40], [0, -40]]) {
      g.p.x = home.x + dx;
      g.p.y = home.y + dy;
      const cut = withClay(g, { spot: 'clay' }, [])[0];
      const dens = g.world.spawnersIn(cut.x - 14, cut.y - 14, cut.x + 14, cut.y + 14).filter((s) => s.def.aggro > 0 && s.level > 6);
      for (const s of dens) expect(Math.hypot(s.x - cut.x, s.y - cut.y), `${s.def.id} from ${dx},${dy}`).toBeGreaterThan(9);
    }
  });

  it('the logs a fire is said to need are the logs it takes', () => {
    for (const ware of WARES)
      for (const heat of [6, 14, 22, 27, 45, 60]) {
        let k: KilnSave = { w: ware.id, at: 0, h: heat * 3 };
        const said = logsToRing(k, ware, ware.level, 0);
        let fed = 0;
        for (let t = 0; !fireAt(k, ware, ware.level, t).done; t++) {
          const f = fireAt(k, ware, ware.level, t);
          expect(logsToRing(k, ware, ware.level, t)).toBe(said - fed);
          if (f.burning || (f.cue !== 'low' && f.cue !== 'sinking')) continue;
          k = { w: ware.id, at: t, h: f.heat, q: f.held, o: f.off, f: 1 };
          fed++;
        }
        expect(fed).toBe(said);
      }
    // the coldest start there is, and one to spare
    expect(logsToRing({ w: 'ware_flask', at: 0, h: 18 }, WARE.ware_flask, 1, 0)).toBeLessThan(FIRST_LOGS);
  });

  it('oak and pitchwood count for the heat in them', () => {
    const of = (bag: Record<string, number>) => inPine((id) => bag[id] ?? 0);
    expect(FUELS.map((f) => f.id)).toEqual(['log_pine', 'log_oak', 'log_pitch']);
    expect([of({}), of({ log_pine: 8 }), of({ log_oak: 2 }), of({ log_pitch: 1 }), of({ log_pine: 1, log_oak: 1 })]).toEqual([0, 8, 3, 1, 2]);
    const g = solo();
    addMat(g.p.inv, 'clay_red', 8);
    addMat(g.p.inv, 'log_oak', 6);
    expect(logsNeeded(g, WARE.ware_flask, startHeat(g).heat)).toBeLessThanOrEqual(9);
    expect(fireWantsLogs(g)).toBe(false);
    expect(act(g, 'kilnSet', 'ware_flask')).toBe('ok');
  });
});

/** The kiln of a player saved and loaded. */
const newGameFrom = (g: Game) => (JSON.parse(JSON.stringify(g.s)) as typeof g.s).player.kiln;
