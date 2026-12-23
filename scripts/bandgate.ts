// The pay gate of company on the realm (docs/design/realm-parties.md §2.5): the same half hour of a tally's ground, alone and
// with one and two adventurers, by the player's level and by realm. The clock starts at the press on the card, so the
// forming and the walk count; a lone player walks the same way. All real: the offer, the bodies, the beasts, falls included.
// Two things are staged: the mates are put in the town (their gear, level and bags are their own), and the tally never fills.
//   npx vite-node scripts/bandgate.ts --seeds 611,612 --levels 10,20,40 [--mates 0,1,2] [--minutes 30] [--folk 320]
// The final gate's: `--rarity 3` better gear on the player, `--over 8` its item level over theirs, `--pick high` the strongest who
// would come, `--lazy 9` a player who strikes one blow in so many seconds and leaves the rest to the others.
import { appendFileSync } from 'node:fs';
import { RNG } from '../src/core/rng';
import { REALM_OPEN } from '../src/data/realmclosed';
import { levelForXp, xpForLevel } from '../src/data/skills';
import type { Monster } from '../src/game/game';
import { makeItem, tierForIlvl } from '../src/game/loot';
import type { Band } from '../src/game/realm/band';
import type { Drawn } from '../src/game/realm/bandkit';
import type { Folk } from '../src/game/realm/folk';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { lowestDurFrac, restore } from '../src/game/repair';
import { isSpecial } from '../src/game/sets';
import type { AgentState } from '../src/game/state';
import { tallyTake, tallyView } from '../src/game/tally';
import { peopled } from '../tests/r2live-kit';

const opt = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const nums = (k: string, d: string) => opt(k, d).split(',').map(Number);
const [seeds, levels, sizes] = [nums('seeds', '611,612,613,614,615'), nums('levels', '10,20,40'), nums('mates', '0,1,2')];
const [minutes, folk, out] = [Number(opt('minutes', '30')), Number(opt('folk', '320')), opt('out', '')];
const [rarity, over, pick, lazy] = [Number(opt('rarity', '1')), Number(opt('over', '0')), opt('pick', ''), Number(opt('lazy', '0'))];
const trace = process.argv.includes('--trace');
const DT = 0.05;

const wall = new Date(2027, 0, 15, 20, 0).getTime();
Date.now = () => wall;
type XY = [number, number];
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** What a player of that level carries: food and draughts bought in the town. */
const FOOD: [from: number, food: string, draught: string][] = [[35, 'food_glow', 'pot_heal_3'], [18, 'food_harvestpie', 'pot_heal_2'], [0, 'food_rootstew', 'pot_heal_1']];

function run(seed: number, lv: number, n: number) {
  const r = new RNG(seed * 31 + lv);
  Math.random = () => r.next();
  const g = peopled(folk, { shared: true, seed, clock: wall });
  prepareTown(g);
  const errors: string[] = [];
  g.sim.onFolkError = (w, e) => errors.push(`${w}: ${e}`);
  const f = g.sim.folk as Folk;
  const fb = f as unknown as { desks: Map<string, { tiles: XY[] }>; stored: WeakMap<AgentState, Drawn>; way(ax: number, ay: number, bx: number, by: number): XY[]; snap(x: number, y: number, r: number): XY | null };
  const band = g.sim.band as Band;
  const desks = fb.desks.get('contracts')!.tiles;
  g.p.xp.combat = xpForLevel(lv);
  // magic gear of their level, the same in every arm
  const gr = new RNG(seed * 7 + lv);
  for (const [slot, base] of [['weapon', 'sword'], ['offhand', 'shield'], ['head', 'helm'], ['chest', 'cuirass'], ['legs', 'greaves'], ['hands', 'gauntlets'], ['feet', 'boots'], ['ring', 'ring'], ['amulet', 'amulet']] as const)
    g.p.equip[slot] = makeItem(gr, base, tierForIlvl(lv + over), lv + over, rarity as never);
  const [, food, draught] = FOOD.find(([from]) => lv >= from)!;
  const stock = () => {
    g.p.inv[0] = { kind: 'mat', id: food, qty: 30 } as never;
    g.p.inv[1] = { kind: 'mat', id: draught, qty: 30 } as never;
  };
  g.recalc();
  g.p.hp = g.stats.maxHp;
  [g.p.x, g.p.y] = desks[0];
  const tick = () => (g.update(DT), townTick(g));
  for (let i = 0; i < 20 / DT; i++) tick();
  [g.p.x, g.p.y] = desks[0];
  if (tallyTake(g) !== 'ok') throw new Error(`no tally: seed ${seed}, level ${lv}`);
  const t = tallyView(g, g.now)!;
  const [mob, ground] = [t.mob!, { x: t.at![1], y: t.at![2] }];
  const run_ = g.p.town!.tally!.run!;

  // who comes: anybody of the realm who may (within 8 levels, sound gear), put in the town with that errand before them
  const may = g.s.agents.filter((a) => Math.abs(levelForXp(a.xp.combat) - lv) <= 8 && lowestDurFrac(a.gear) >= 0.25).map((a) => ({ a, k: gr.next() })).sort((x, y) => (pick === 'high' ? y.a.xp.combat - x.a.xp.combat : 0) || x.k - y.k).map((x) => x.a);
  const mates = may.slice(0, n);
  const got = { xp: 0, gold: 0, gear: 0, special: 0, kills: 0, falls: 0, eaten: 0, fell: 0, elites: 0, spoils: 0, first: 0, by: 0, whole: 0, own: 0, near: 0, strikes: 0, foes: 0, looks: 0, rests: 0, mates: [] as number[] };
  mates.forEach((a, i) => {
    g.sim.setOnline(a, true);
    g.sim.schedule(a, g.now + 4 * 3600);
    delete a.bonds;
    for (const it of Object.values(a.gear)) if (it) restore(it);
    [a.x, a.y] = desks[1 + i] ?? desks[0];
    a.hp = g.sim.runtimeOf(a).stats.maxHp;
    g.sim.grid.move(a);
    f.bodies.set(a.id, { act: 'idle', phase: 'work', x: a.x, y: a.y, way: [], until: g.now + 1e6, live: false, wait: 0, stuck: 0, yields: '', deaths: a.deaths });
    fb.stored.set(a, { act: 'fight', at: [ground.x, ground.y], yields: '' });
    got.mates.push(levelForXp(a.xp.combat));
  });
  // pressed as soon as they are named
  const press = () => {
    const o = band.view('player');
    if ((o.run?.mates.length ?? 0) >= n) return true;
    const x = o.offers.find((q) => q.key === 'tally' && mates.some((a) => a.id === `a${q.n}`));
    if (x) band.ask('tally', x.n);
    return false;
  };
  const t00 = g.now;
  while (n && !press()) {
    if (g.now - t00 > 120) throw new Error(`nobody named: seed ${seed}, level ${lv}`);
    tick();
  }
  const levelsUp = () => {
    // (the level stands still: what is measured is the pay of this level)
    got.xp += g.p.xp.combat - xpForLevel(lv);
    g.p.xp.combat = xpForLevel(lv);
  };
  const reward = g.killMonster.bind(g);
  g.killMonster = (m, killer) => {
    const was = new Set(g.loot);
    const xp = g.p.xp.combat;
    // (how much of what the company dealt was the player's: what another table would pay can be told from the same run)
    const dealt = (ref: string) => m.contrib.get(ref) ?? 0;
    const ours = mates.reduce((n, a) => n + (band.has(a) ? dealt(a.id) : 0), dealt('player'));
    reward(m, killer);
    for (const l of g.loot)
      if (!was.has(l) && (l.owner === undefined || l.owner === 'player')) {
        got.gold += l.gold;
        if (l.entry?.kind === 'item') got.gear++, m.elite && got.spoils++, isSpecial(l.entry.item) && got.special++;
      }
    if (g.p.xp.combat > xp) got.kills++, m.elite && got.elites++, killer !== 'player' && got.by++, (got.whole += m.xp), (got.own += ours ? (m.xp * dealt('player')) / ours : 0);
    levelsUp();
  };

  // on foot by the roads, then the kind, the nearest that no mate is on
  const t0 = g.now;
  g.invuln = 0;
  let way: XY[] = [];
  let { deaths } = g.p.stats;
  const left = new Map<Monster, number>();
  let [hp, since] = [0, 0];
  let [x0, y0, moved] = [0, 0, 0];
  const end = t0 + minutes * 60;
  const crew = mates.map((a) => (band as unknown as { mates: Map<string, { fell?: boolean; low?: number }> }).mates.get(a.id));
  const went: string[] = [];
  // (who fell on the way home, within two minutes, fell for the company too)
  const alive = mates.map((a) => a.deaths);
  const gone: number[] = [];
  let late = 0;
  let [blows, next_] = [0, 0];
  for (let i = 0; g.now < end; i++) {
    tick();
    mates.forEach((a, k) => !went[k] && !band.has(a) && ((went[k] = `${crew[k]?.fell ? 'fell' : crew[k]?.low ? 'home' : 'left'} ${((g.now - t0) / 60).toFixed(1)}`), (gone[k] = g.now), (alive[k] = a.deaths)));
    mates.forEach((a, k) => gone[k] && !went[k].startsWith('fell') && g.now - gone[k] < 120 && a.deaths > alive[k] && (late++, (alive[k] = a.deaths)));
    run_.n = 0;
    if (trace && n && i % 200 === 0) console.log(((g.now - t0) / 60).toFixed(1), JSON.stringify(band.view('player').run?.mates.map((m) => [m.doing, m.far, m.hp])), g.action?.type ?? '-', g.path.length, Math.round(g.p.hp), JSON.stringify(band.count.ended));
    if (i % 4) continue;
    stock();
    const share = g.p.hp / g.stats.maxHp;
    // (who falls wakes whole in the same tick, far away: their health never says so)
    if (g.p.stats.deaths > deaths) got.falls++, (deaths = g.p.stats.deaths), (way = []);
    if (got.first && i % 20 === 0) {
      got.looks++;
      for (const m of g.monsters) if (!m.dead && m.def.id === mob && far(m, g.p) < 24) got.foes++;
      if (!g.action) got.rests++;
      for (const a of mates) if (band.has(a)) far(a, g.p) < 14 && got.near++, band.order(a).do === 'strike' && got.strikes++;
    }
    if (share < 0.6) got.eaten++, g.quickEat();
    if (share < 0.4) g.quickDrink();
    if (far(g.p, { x: x0, y: y0 }) > 0.3) [x0, y0, moved] = [g.p.x, g.p.y, g.now];
    // (one blow, and the rest is for the others)
    if (lazy && got.first) {
      const sum = g.monsters.reduce((n, m) => n + (m.contrib.get('player') ?? 0), 0);
      if (g.action?.type === 'attack' && sum > blows) (g.action = null), (next_ = g.now + lazy);
      blows = sum;
      if (g.now < next_) {
        if (g.action?.type === 'attack') g.action = null;
        continue;
      }
    }
    const on = g.action?.type === 'attack' && !g.action.monster.dead ? g.action.monster : null;
    if (on && on.hp !== hp) [hp, since] = [on.hp, g.now];
    if (on && g.now - since < 8) continue;
    if (on) left.set(on, g.now + 60), (g.action = null);
    const target = g.monsters.find((m) => m.target === 'player' && !m.dead && far(m, g.p) < 4 && !((left.get(m) ?? 0) > g.now));
    const theirs = new Set(mates.map((a) => { const o = band.has(a) ? band.order(a) : null; return o?.do === 'strike' ? o.m : null; }));
    let best: Monster | null = target ?? null;
    let bd = Infinity;
    if (!best)
      for (const m of g.monsters) {
        if (m.dead || m.def.id !== mob || m.level > lv + 5 || (left.get(m) ?? 0) > g.now) continue;
        const d = far(m, g.p) + (theirs.has(m) ? 12 : 0);
        if (d < 24 && d < bd) (best = m), (bd = d);
      }
    if (best) {
      got.first ||= g.now - t0;
      way = [];
      g.action = { type: 'attack', monster: best };
      [hp, since] = [best.hp, g.now];
      continue;
    }
    if (g.path.length && g.now - moved < 3) continue;
    // nothing near: to the ground, then round it
    if (!way.length) {
      const to = far(g.p, ground) > 30 ? ground : g.monsters.filter((m) => !m.dead && m.def.id === mob && far(m, ground) < 70 && !((left.get(m) ?? 0) > g.now)).sort((p, q) => far(p, g.p) - far(q, g.p))[0] ?? ground;
      way = fb.way(g.p.x, g.p.y, to.x, to.y).map((w) => [...w] as XY);
    }
    const next = way.shift();
    const to = next && fb.snap(next[0], next[1], 6);
    if (to) (g.path = g.world.findPath(g.p.x, g.p.y, to[0], to[1], 60_000) ?? []), (moved = g.now);
  }
  got.fell = mates.filter((a) => !band.has(a)).length;
  const h = 60 / minutes;
  const row = { seed, lv, n, mob, xp: Math.round(got.xp * h), gold: Math.round(got.gold * h), gear: +(got.gear * h).toFixed(1), special: +(got.special * h).toFixed(1), kills: got.kills * h, elites: got.elites * h, spoils: got.spoils * h, by: got.by * h, whole: Math.round(got.whole * h), own: Math.round(got.own * h), foes: +(got.foes / got.looks).toFixed(1), idle: +(got.rests / got.looks).toFixed(2), near: +(got.near / got.looks).toFixed(2), strikes: +(got.strikes / got.looks).toFixed(2), falls: got.falls, ate: got.eaten, first: Math.round(got.first), mates: got.mates.join('/'), lost: got.fell, went, ended: { ...band.count.ended }, late, errors: [...new Set(errors)] };
  const line = JSON.stringify(row);
  console.log(line);
  if (out) appendFileSync(out, line + '\n');
}

REALM_OPEN.party = true;
for (const seed of seeds) for (const lv of levels) for (const n of sizes) run(seed, lv, n);
