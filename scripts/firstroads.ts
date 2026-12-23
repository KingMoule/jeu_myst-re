// How a new character fares on the roads the first goals send them down (docs/design/first-lands.md): from where the last
// goal left them (the town's middle, or the place before) to what the arrow points at, click by click along it, a while
// at its foot, and home, with the gear and food the goals give. Headless.
//   npx vite-node scripts/firstroads.ts <solo|realm> [--walks 20] [--who careful,curious,careless] [--places gw_lookout,...]
// careful: eats at half, fights only what attacks them, turns for home when hurt with nothing left to eat.
// curious: eats at a third, never runs, and tries their arm for ten seconds on the beast nearest the foot of the place.
// careless: strikes every beast they pass, eats late, never turns back, and wanders the woods round the place for a while.
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';
import { levelForXp } from '../src/data/skills';
import { mine } from '../src/game/actor';
import { Game, type Monster } from '../src/game/game';
import { GOAL_TARGETS, currentGoal, findTarget } from '../src/game/goalmarker';
import { addMat, countMat, newInventory } from '../src/game/inventory';
import { ensurePlaces, markerSpots, placeFound } from '../src/game/places';
import { BigWorld } from '../src/game/realm/bigworld';
import { startFolk } from '../src/game/realm/folk';
import { RealmGameWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmPlan } from '../src/game/realm/plan';
import { newGame } from '../src/game/save';

type Who = 'careful' | 'curious' | 'careless';
const realm = process.argv[2] === 'realm';
const opt = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const WALKS = Number(opt('walks', '20'));
const WHO = opt('who', 'careful,curious,careless').split(',') as Who[];
const ONLY = opt('places', '').split(',').filter(Boolean);
/** Food in the bags: the five of a new character and the five the Hearth goal cooks, less what the first fights ate. */
const FOOD = Number(opt('food', '6'));
const DT = 0.1;
const SEED = Number(opt('seed', '7'));

function game(): Game {
  if (!realm) return new Game(newGame('Probe', SEED), SEED);
  const cfg = harnessRealm();
  const big = new BigWorld(new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }), cfg);
  const g = new Game(harnessState('Probe', SEED), SEED, cfg, new RealmGameWorld(big));
  g.wallClock = () => 1_800_000_000_000;
  startFolk(g, 60);
  return g;
}
const g = game();
const home = { x: g.p.x, y: g.p.y };
let from = home;
const run = (s: number, f?: () => boolean) => {
  for (let i = 0; i < s / DT; i++) {
    g.update(DT);
    if (f?.()) return true;
  }
  return false;
};
const D = (o: { x: number; y: number }) => Math.hypot(o.x - g.p.x, o.y - g.p.y);
run(20);

// the first goals in order, up to the fifteenth, and the combat xp their own fights gave (three slimes, and the one that scratched them)
const goals: string[] = [];
for (let k = 0; k < 18; k++) goals.push(currentGoal(goals, realm)!.id);
const slimeXp = 15;
const xpAt = (goal: string) => {
  const i = goals.indexOf(goal);
  let xp = i > goals.indexOf('slime') ? 3 * slimeXp : 0;
  if (i > goals.indexOf('quaff')) xp += slimeXp;
  if (goals.includes('steel') && i > goals.indexOf('steel')) xp += 8 * slimeXp;
  return xp;
};
const seen = () => ({ px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, stationAt: g.world.stationNear ? (id: string) => g.world.stationNear!(id, g.p.x, g.p.y) : undefined, monsters: g.monsters, spots: markerSpots(g.world) });

function fresh(goal: string) {
  g.p.xp.combat = xpAt(goal);
  const armed = goals.indexOf(goal) > goals.indexOf('smelt');
  g.p.inv = newInventory();
  addMat(g.p.inv, 'food_minnow', goals.indexOf(goal) > goals.indexOf('cook') ? FOOD : 5);
  g.p.equip = { weapon: makeItem(new RNG(SEED), 'sword', 1, armed ? 4 : 1, 0) };
  g.p.goalsDone = goals.slice(0, goals.indexOf(goal));
  g.p.tonics = [];
  g.p.gold = 50;
  g.p.stats.deaths = 0;
  ensurePlaces(mine(g)).found = [];
  ensurePlaces(mine(g)).d = {};
  g.p.x = from.x;
  g.p.y = from.y;
  g.path = [];
  g.action = null;
  g.recalc();
  g.p.hp = g.stats.maxHp;
}

let foes = new Map<string, number>();
let last = '';
const hurt = g.hurtPlayer.bind(g);
g.hurtPlayer = (n, l, src) => {
  const was = g.p.hp;
  hurt(n, l, src);
  if (g.p.hp < was || g.p.stats.deaths) foes.set(`${src} L${l}`, (foes.get(`${src} L${l}`) ?? 0) + 1), (last = `${src} L${l}`);
};
let low = 1;

/** One click along the arrow: as far as the screen shows, on the nearest ground there that can be walked to. */
const CLICK = 13;
function hop(x: number, y: number) {
  const d = Math.hypot(x - g.p.x, y - g.p.y);
  const k = Math.min(1, CLICK / d);
  const cx = Math.floor(g.p.x + (x - g.p.x) * k);
  const cy = Math.floor(g.p.y + (y - g.p.y) * k);
  // (inside the walls they take the street, as anyone does)
  if (g.world.inTown(g.p.x, g.p.y) || g.world.inTown(cx, cy)) return void (g.walkTo(Math.floor(x), Math.floor(y)) || side(Math.floor(x), Math.floor(y)));
  for (let r = 0; r < 7; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && g.world.walkable(cx + dx, cy + dy) && g.walkTo(cx + dx, cy + dy)) {
          if (g.path.length > 0 && g.path.length < CLICK * 4) return;
          g.path = [];
        }
  side(Math.floor(x), Math.floor(y));
}
function side(x: number, y: number) {
  const to = g.world.approachTile(x, y, g.p.x, g.p.y);
  if (to) g.walkTo(to[0], to[1]);
}

/** Lives by `who`'s rules while on the way to (x, y); true once `there`, false when dead, turned back or out of time. */
function go(who: Who, x: number, y: number, there: () => boolean, sec: number, home = false, prey?: Monster): boolean {
  let turned = false;
  let next = 0;
  for (let t = 0; t < sec; t += DT) {
    g.update(DT);
    if (g.p.stats.deaths) return false;
    const hp = g.p.hp / g.stats.maxHp;
    low = Math.min(low, hp);
    if (there()) return true;
    if (hp < (who === 'careful' ? 0.5 : who === 'curious' ? 0.34 : 0.2) && countMat(g.p.inv, 'food_minnow') && g.eatTimer <= 0) g.quickEat();
    const on = g.monsters.filter((m) => !m.dead && m.target === g.actor.ref && D(m) < 9);
    if (who === 'careful' && hp < 0.35 && !countMat(g.p.inv, 'food_minnow') && !home && !turned) turned = true;
    if (turned) return false;
    let foe: Monster | undefined = on.sort((a, b) => D(a) - D(b))[0];
    if (!foe && prey && !prey.dead) foe = prey;
    if (!foe && who === 'careless' && hp > 0.4) foe = g.monsters.filter((m) => !m.dead && !m.boss && D(m) < 7).sort((a, b) => D(a) - D(b))[0];
    if (foe && !(home && who === 'careful' && hp < 0.35)) {
      if (g.action?.type !== 'attack' || g.action.monster.dead) (g.action = { type: 'attack', monster: foe }), (g.path = []);
      continue;
    }
    if (g.action?.type === 'attack') g.action = null;
    if (g.action?.type === 'place' || g.action?.type === 'gather') continue;
    if (g.path.length > CLICK && !g.world.inTown(g.p.x, g.p.y) && t >= next) g.path = []; // (out of the gate: by the arrow from here)
    if (t >= next && !g.path.length) {
      next = t + 0.5;
      hop(x, y);
    }
  }
  return there();
}

for (const goal of goals) {
  const spec = GOAL_TARGETS[goal];
  if (!spec || 'station' in spec) {
    from = home;
    continue;
  }
  fresh(goal);
  run(1);
  let t = findTarget(spec, seen());
  if (!t) continue;
  const start = from;
  const at = g.world.walkable(Math.floor(t.x), Math.floor(t.y)) ? [Math.floor(t.x), Math.floor(t.y)] : g.world.approachTile(Math.floor(t.x), Math.floor(t.y), g.p.x, g.p.y)!;
  const onward = { x: at[0] + 0.5, y: at[1] + 0.5 };
  if (ONLY.length && !ONLY.includes(t.ref || goal)) {
    from = onward;
    continue;
  }
  for (const who of WHO) {
    if (who === 'careless' && !('spot' in spec)) continue;
    const died: string[] = [];
    const hit = new Map<string, number>();
    let turned = 0;
    let got = 0;
    const lows: number[] = [];
    const picked = new Map<string, number>();
    const t0 = Date.now();
    for (let w = 0; w < WALKS; w++) {
      from = home;
      fresh(goal);
      run(25); // (the woods fill again)
      from = start;
      fresh(goal);
      foes = new Map();
      low = 1;
      const near = () => Math.hypot(t!.x - g.p.x, t!.y - g.p.y) < 2.2;
      // (from afar the arrow says about where; near it, exactly)
      let ok = go(who, t.x, t.y, () => Math.hypot(t!.x - g.p.x, t!.y - g.p.y) < 24, 120);
      t = findTarget(spec, seen()) ?? t;
      ok &&= go(who, t.x, t.y, near, 60);
      if (ok && 'spot' in spec) {
        const until = () => placeFound(g, t!.ref);
        if (g.useSite(t.x, t.y)) ok = go(who, t.x, t.y, until, 25) || !g.p.stats.deaths;
        if (until()) got++;
        // a look round from the foot of it, and the first beast they fancy
        if (ok && who === 'curious') {
          const m = g.monsters.filter((q) => !q.dead && !q.boss && D(q) < 12).sort((a, b) => D(a) - D(b))[0];
          if (m) (g.action = { type: 'attack', monster: m }), (g.path = []), picked.set(`${m.name} L${m.level}`, (picked.get(`${m.name} L${m.level}`) ?? 0) + 1);
          for (let k = 0; k < 6 && m && !m.dead && ok && !g.p.stats.deaths; k++) ok = go(who, g.p.x, g.p.y, () => m.dead, 10, false, m);
        } else if (ok) go(who, t.x, t.y, () => false, 20);
      } else if (ok) {
        got++;
        // (at the tree, the vein, the water: half a minute of work)
        const node = 'node' in spec ? g.world.nodeOn(Math.floor(t.x), Math.floor(t.y)) : undefined;
        if (node) g.startGather(node);
        go(who, t.x, t.y, () => false, 30);
      }
      if (who === 'careless')
        for (let k = 0; k < 4 && !g.p.stats.deaths; k++) {
          const a = (k * 2 + w) * 1.3;
          go(who, t.x + Math.cos(a) * 16, t.y + Math.sin(a) * 16, () => false, 15);
        }
      if (!g.p.stats.deaths) {
        if (!ok && who !== 'curious') turned++; // (theirs is a fight broken off)
        go(who, home.x, home.y, () => D(home) < 25, 120, true);
      }
      if (g.p.stats.deaths) died.push(last);
      lows.push(g.p.stats.deaths ? 0 : low);
      for (const [k, n] of foes) hit.set(k, (hit.get(k) ?? 0) + n);
    }
    from = onward;
    lows.sort((a, b) => a - b);
    const tally = (l: Iterable<[string, number]>) => [...l].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} x${n}`).join(', ');
    const by = new Map<string, number>();
    for (const d of died) by.set(d, (by.get(d) ?? 0) + 1);
    console.log(`${goal.padEnd(8)} ${(t.ref || t.label).padEnd(15)} ${who.padEnd(8)} C${levelForXp(xpAt(goal))}  lived ${WALKS - died.length}/${WALKS}  done ${got}  turned ${turned}  lowest health: median ${Math.round(lows[WALKS >> 1] * 100)}% worst ${Math.round(lows[0] * 100)}%${died.length ? `  felled by ${tally(by)}` : ''}${picked.size ? `  | tried ${tally(picked)}` : ''}${hit.size ? `  | blows ${tally(hit)}` : ''}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
}
