import { describe, expect, it } from 'vitest';
import { LATE_IDS } from '../src/data/aims';
import { MAT, MATERIALS } from '../src/data/items';
import { BLUE_BANK } from '../src/data/kiln';
import { MONSTER } from '../src/data/monsters';
import { PLAYER_RECIPES, RECIPE, RECIPES } from '../src/data/recipes';
import { SKILLS, xpForLevel } from '../src/data/skills';
import { clayCut, cutUnder, withClay } from '../src/game/kiln';
import { Game } from '../src/game/game';
import { OPS, opAt } from '../src/game/ops';
import { migrate, newGame } from '../src/game/save';
import { emptyXp, totalLevel } from '../src/game/state';
import { onCutGround, postSpot } from '../src/render/kiln';

describe('Kilncraft is open', () => {
  it('goods, rows and the skill stand last; no ware row is one of the sim\'s', () => {
    expect(MATERIALS.slice(-LATE_IDS.length).map((m) => m.id)).toEqual(LATE_IDS);
    expect(SKILLS[SKILLS.length - 1].id).toBe('kilncraft');
    expect(MAT.ware_flask.name).toBe('Clay Flask');
    expect(RECIPE.brew_flask_1).toBeDefined();
    expect(PLAYER_RECIPES.slice(0, RECIPES.length)).toEqual(RECIPES);
    expect(RECIPES.some((r) => r.id === 'brew_flask_1')).toBe(false);
    // (ticket 3.1: the aim rows are the sim's too)
    expect(RECIPES.some((r) => r.id === 'cook_perch')).toBe(true);
  });
  it('a total level counts Kilncraft only once it has some xp', () => {
    const xp = emptyXp();
    const n = SKILLS.length - 1;
    expect(totalLevel(xp)).toBe(n);
    xp.kilncraft = 1;
    expect(totalLevel(xp)).toBe(n + 1);
    xp.kilncraft = xpForLevel(4);
    expect(totalLevel(xp)).toBe(n + 4);
    xp.kilncraft = 0;
    expect(totalLevel(xp)).toBe(n);
  });
  it('a save from before it loads with defaults', () => {
    const old = JSON.parse(JSON.stringify(newGame('Before')));
    delete old.player.xp.kilncraft;
    const s = migrate(old);
    expect(s.player.xp.kilncraft).toBe(0);
    expect(s.player.kiln).toBeUndefined();
  });
  it('the solo kiln is worked from the Mason\'s Yard, and a shoal has its cut', () => {
    const g = new Game(newGame('Open'));
    const yard = g.world.station('yard');
    [g.p.x, g.p.y] = [yard.x + 0.5, yard.y + 0.5];
    expect(opAt(OPS.kilnSet, g)).toBe(true);
    const cuts = g.world.nodes.map((n) => clayCut(g.world, n)).filter((c) => !!c);
    expect(cuts.length).toBeGreaterThan(0);
    for (const c of cuts) {
      expect(g.world.walkable(c.x, c.y)).toBe(true);
      expect(cutUnder(g, c.x, c.y)).toMatchObject({ x: c.x, y: c.y });
    }
    // the fen's, the one before it, in the pool west of the croft, and the quiet run's (world gen step 32)
    const blue = cuts.filter((c) => c.clay === 'clay_blue');
    expect(blue.map((c) => [c.x, c.y])).toEqual([[37, 100], [70, 90], [38, 93]]);
    const near = blue[1];
    expect([near.node.x, near.node.y]).toEqual([...BLUE_BANK]);
    expect(g.world.zoneAt(near.x, near.y)).toBe(1);
    expect(g.world.findPath(100, 103, near.x, near.y)!.length).toBeLessThan(60);
    expect(Math.min(...g.world.stations.map((s) => Math.hypot(s.x - near.x, s.y - near.y)))).toBeGreaterThan(5);
    expect(withClay(g, { spot: 'clay' }, []).map((s) => s.kind)).toEqual(['clay']);
    expect(withClay(g, { spot: 'stair' }, [])).toEqual([]);
  });
  it('the marker goes to the nearest red cut a digger is left in peace at, else to the nearest', () => {
    const g = new Game(newGame('Open'));
    const spot = () => withClay(g, { spot: 'clay' }, [])[0];
    const cuts = g.world.nodes.map((n) => clayCut(g.world, n)).filter((c) => c?.clay === 'clay_red' && c.node.def.id === 'fish_minnow').map((c) => c!);
    const by = () => [...cuts].sort((a, b) => Math.hypot(a.node.x + 0.5 - g.p.x, a.node.y + 0.5 - g.p.y) - Math.hypot(b.node.x + 0.5 - g.p.x, b.node.y + 0.5 - g.p.y));
    const at = (c: (typeof cuts)[number]) => ({ x: c.x + 0.5, y: c.y + 0.5 });
    // (every haunt and camp gone, then one put where it is wanted)
    g.world.spawners.length = 0;
    g.world.camps.length = 0;
    const [first] = by();
    [g.p.x, g.p.y] = [first.x + 0.5, first.y + 0.5];
    const near = by()[0];
    expect(spot()).toMatchObject(at(near));
    const far = by().find((c) => Math.hypot(c.x - near.x, c.y - near.y) > 34)!;
    const put = (id: string, level: number, x = near.x + 6, y = near.y) => g.world.spawners.push({ idx: g.world.spawners.length, def: MONSTER[id], x, y, level, max: 1, alive: 0, nextAt: 0 });
    // what is within 3 levels, what never attacks of itself, and what is far off do not count
    put('bandit', 4);
    put('boar', 16);
    put('bandit', 9, near.x + 20);
    expect(spot()).toMatchObject(at(near));
    put('bandit', 5);
    const next = by().find((c) => Math.hypot(near.x + 6 - c.x, near.y - c.y) > 14 && Math.hypot(near.x + 20 - c.x, near.y - c.y) > 14)!;
    expect(far).toBeDefined();
    expect(spot()).toMatchObject(at(next));
    // a stronger digger goes to the nearest
    g.p.xp.combat = xpForLevel(6);
    expect(spot()).toMatchObject(at(near));
    g.p.xp.combat = 0;
    // a camp counts too, and with none calm it is the nearest again
    g.world.spawners.length = 0;
    cuts.forEach((c, i) => g.world.camps.push({ i, x: c.x + 3, y: c.y, zone: 1, level: 9 }));
    expect(spot()).toMatchObject(at(near));
    g.world.camps.splice(0, g.world.camps.length, { i: 0, x: near.x + 3, y: near.y, zone: 1, level: 9 });
    expect(spot()).not.toMatchObject(at(near));
  });
  it('a cut keeps its ground: a signpost there is drawn a step on, one elsewhere stays', () => {
    const g = new Game(newGame('Open'));
    const w = g.world;
    for (const n of w.nodes) {
      const c = clayCut(w, n);
      if (!c) continue;
      expect(onCutGround(w, c.x, c.y)).toBe(true);
      const [x, y] = postSpot(w, c.x, c.y);
      expect(Math.max(Math.abs(x - c.x), Math.abs(y - c.y))).toBeLessThanOrEqual(1);
      if (x !== c.x || y !== c.y) expect(w.walkable(x, y) && !onCutGround(w, x, y)).toBe(true);
    }
    const yard = w.station('yard');
    expect(postSpot(w, yard.x, yard.y)).toEqual([yard.x, yard.y]);
  });
});
