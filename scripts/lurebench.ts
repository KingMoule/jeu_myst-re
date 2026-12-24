// Is a lure a farm (docs/design/items2.md §4.2, §4.6)? A player's hour of hunting in each land, bare and calling whenever the
// ten minutes are over: elites, xp and gold, the lures' price taken off. Every kill, roll and call is the game's own;
// only the time is a model, dropbench.ts's: 8 s of walking and 10 s for an ordinary beast's health, more for an elite's.
//   npx vite-node scripts/lurebench.ts [--hours 60] [--seed 7]      (exit code 1: over the 25% of §6)
// Goods count at their table worth, gear at what the counter pays (`loot`) or at what it lists for (`listed`).
import { ELITE_FANG } from '../src/data/talismans';
import { ITEMS } from '../src/data/itembook';
import { MAT } from '../src/data/items';
import { ZONES } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { refOf } from '../src/game/actor';
import { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { LURE_WAIT, lureWait } from '../src/game/lures';
import { itemValue, vendorPrice } from '../src/game/loot';
import { newGame } from '../src/game/save';

const opt = (name: string, def: number) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : def);
const HOURS = opt('--hours', 60);
const SEED = opt('--seed', 7);
interface Hour { kills: number; elites: number; xp: number; loot: number; listed: number; fangs: number; lures: number }

function hunt(zone: number, lure: string | undefined): Hour {
  const g = new Game(newGame('Bench', SEED), SEED);
  g.r.state = SEED;
  g.s.agents = [];
  const spots = g.world.spawners.filter((s) => s.def.zone === zone && !s.def.regional && g.world.zoneAt(s.x, s.y) === zone);
  const level = Math.round(spots.reduce((n, s) => n + s.level, 0) / spots.length);
  g.p.xp.combat = xpForLevel(level);
  const h: Hour = { kills: 0, elites: 0, xp: 0, loot: 0, listed: 0, fangs: 0, lures: 0 };
  const end = g.s.time + HOURS * 3600;
  for (let k = 0; g.s.time < end; k++) {
    g.monsters = [];
    g.loot = [];
    g.floaters = [];
    const m = g.spawnMonster(spots[(k * 7) % spots.length].idx);
    const plain = m.elite ? 0 : m.maxHp;
    [g.p.x, g.p.y] = [m.x, m.y];
    g.p.hp = g.stats.maxHp;
    if (lure && lureWait(g.p, g.now) === 0) {
      addMat(g.p.inv, lure, 1);
      g.useConsumable(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === lure));
      if (countMat(g.p.inv, lure)) removeMat(g.p.inv, lure, 1);
      else h.lures++;
    }
    const tough = m.elite ? (plain ? m.maxHp / plain : 2.8) * (1 + (m.elite.shield ? 0.3 : 0)) : 1;
    g.s.time += 8 + 10 * tough;
    const xp = g.p.xp.combat;
    m.contrib.set(refOf(g), m.maxHp);
    g.killMonster(m, refOf(g));
    h.kills++;
    if (m.elite) h.elites++;
    h.xp += g.p.xp.combat - xp;
    g.p.xp.combat = xpForLevel(level);
    for (const l of g.loot) {
      let v = l.gold;
      let w = l.gold;
      if (l.entry?.kind === 'mat') (v += MAT[l.entry.id].baseValue * l.entry.qty), (w = v), (h.fangs += l.entry.id === ELITE_FANG ? l.entry.qty : 0);
      else if (l.entry) (v += vendorPrice(l.entry.item)), (w += l.entry.item.rarity ? itemValue(l.entry.item) : vendorPrice(l.entry.item));
      h.loot += v;
      h.listed += w;
    }
  }
  if (lure) (h.loot -= h.lures * MAT[lure].baseValue), (h.listed -= h.lures * MAT[lure].baseValue);
  for (const key of Object.keys(h) as (keyof Hour)[]) h[key] /= HOURS;
  return h;
}

let over = false;
console.log(`an hour of hunting, bare > with a lure every ${LURE_WAIT / 60} minutes (${HOURS} h, seed ${SEED})`);
for (const e of ITEMS) {
  if (!e.lure) continue;
  const [a, b] = [hunt(e.lure, undefined), hunt(e.lure, e.id)];
  const show = (k: keyof Hour, d = 0) => `${k} ${a[k].toFixed(d)} > ${b[k].toFixed(d)}${a[k] ? ` (${b[k] >= a[k] ? '+' : ''}${((b[k] / a[k] - 1) * 100).toFixed(0)}%)` : ''}`;
  console.log(`${ZONES[e.lure].name}, ${e.name} (${e.worth} g): ${[show('kills'), show('elites', 1), show('xp'), show('loot'), show('listed'), show('fangs', 1), `lures ${b.lures.toFixed(1)}`].join(', ')}`);
  over ||= b.loot > 1.25 * a.loot || b.xp > 1.25 * a.xp;
}
process.exit(over ? 1 : 0);
