import { dist, fmtGold } from '../core/util';
import { MAT } from '../data/items';
import { PEATMAW, PEATMAW_LEVEL, POOL_BUNDLES, POOL_KNOT, POOL_KNOT_GOLD, POOL_KNOT_GOODS, POOL_RIPE, POOL_TALE, type PoolBundle } from '../data/keepingpool';
import { PLACE_LORE } from '../data/places';
import { charOf, mine, refOf } from './actor';
import type { Game, Monster } from './game';
import { countMat, removeMat } from './inventory';
import type { PlaceUse, PlacesSave } from './places';
import { realmDay, untilNextDay } from './ruins';
import type { PlaceSite } from './world';

/**
 * The Keeping Pool (docs/design/keeping-pool.md, data/keepingpool.ts): the rules. game/places.ts hands its clicks,
 * spent state and tick here. Saved in the existing maps of `PlacesSave`, by the site's id:
 *  - `n`: the sunk bundle's index + 1 (0: the pool is empty), + POOL_KNOT once the old knot has come up;
 *  - `d`: the realm day the bundle went down (absent while the pool is empty).
 * The awake Peatmaw is runtime only.
 */
export interface PoolState {
  /** The bundle in the pool (null: empty). */
  sunk: PoolBundle | null;
  /** Realm days it has lain, 0..POOL_RIPE (0: it went down today, and cannot be hauled yet). */
  days: number;
  /** What it gives if hauled now (0 on the day it went down). */
  qty: number;
  /** It has lain the full count: the Peatmaw sits on it. */
  ripe: boolean;
  /** The bundle a click would sink now: the one the player carries the most of (null: none in full, or one is down). */
  next: PoolBundle | null;
}

const stageOf = (g: Game, id: string): number => mine(g).places?.n?.[id] ?? 0;
export const matList = (it: { id: string; qty: number }) => `${it.qty} ${MAT[it.id].name}`;
/** Every bundle the pool takes: "4 Rough Hide, 6 Oak Log, ... or 3 Moonbarley". */
export const poolWants = () => POOL_BUNDLES.map((b) => matList(b.put)).join(', ').replace(/, ([^,]*)$/, ' or $1');

/** The pool as it lies for the acting player. */
export function poolState(g: Game, id: string): PoolState {
  const sunk = POOL_BUNDLES[(stageOf(g, id) % POOL_KNOT) - 1] ?? null;
  if (sunk) {
    // (a day lost from the save reads as long ago: the bundle itself is never lost)
    const days = Math.max(0, Math.min(POOL_RIPE, realmDay(g.now) - (mine(g).places?.d[id] ?? -POOL_RIPE)));
    return { sunk, days, qty: days ? sunk.out.qty[days - 1] : 0, ripe: days >= POOL_RIPE, next: null };
  }
  let next: PoolBundle | null = null;
  let most = 0;
  for (const b of POOL_BUNDLES) {
    const n = Math.floor(countMat(g.p.inv, b.put.id) / b.put.qty);
    if (n > most) {
      most = n;
      next = b;
    }
  }
  return { sunk: null, days: 0, qty: 0, ripe: false, next };
}

/**
 * A click by the pool. The first only looks (it says what the rope takes); then a click sinks a bundle, and from the
 * next realm day a click hauls it up, which frees the rope at once: the same visit can sink the next bundle.
 */
export function usePool(g: Game, site: PlaceSite, save: PlacesSave): PlaceUse {
  if (g.p.hp <= 0) return 'none';
  const id = site.id;
  const first = !save.found.includes(id);
  if (first) save.found.push(id);
  if (!save.seen.includes(id)) save.seen.push(id);
  if (first) g.system(PLACE_LORE[id], '#e8d8a8');
  const st = poolState(g, id);
  const n = (save.n ??= {});
  if (!st.sunk) {
    if (first || !st.next) {
      g.toast(`${POOL_TALE.want}: ${poolWants()}.`, '#d8c090');
      g.emit('places');
      g.checkGoals();
      return first ? 'look' : 'need';
    }
    const b = st.next;
    removeMat(g.p.inv, b.put.id, b.put.qty);
    g.ledgerGoods('out', 'places', b.put.id, b.put.qty);
    n[id] = (stageOf(g, id) >= POOL_KNOT ? POOL_KNOT : 0) + POOL_BUNDLES.indexOf(b) + 1;
    save.d[id] = realmDay(g.now);
    g.system(b.sink, '#d8c090');
    g.toast(`${matList(b.put)} sunk in the pool. Haul it up from tomorrow, or let it lie: it gains for ${POOL_RIPE} days.`, '#d8c090');
    done(g, site, 'pickup');
    return 'sink';
  }
  if (!st.days) {
    g.toast(`The peat has hardly touched it. Try again in ${Math.ceil(untilNextDay(g.now) / 3600)}h.`, '#cccccc');
    return 'done';
  }
  const b = st.sunk;
  const knot = stageOf(g, id) >= POOL_KNOT;
  n[id] = POOL_KNOT;
  delete save.d[id];
  g.giveFound('places', b.out.id, st.qty);
  g.addXp(b.skill, b.xp * st.days);
  g.system(b.haul, '#d8c090');
  g.toast(`Hauled up: ${matList({ id: b.out.id, qty: st.qty })}.`, MAT[b.out.id].color);
  if (!knot) {
    g.system(POOL_TALE.knot, '#e8d8a8');
    g.credit(refOf(g), POOL_KNOT_GOLD, 'places');
    g.ledger('in', 'places', POOL_KNOT_GOLD);
    for (const it of POOL_KNOT_GOODS) g.giveFound('places', it.id, it.qty);
    g.toast(`In the waxed parcel: ${fmtGold(POOL_KNOT_GOLD)}, ${POOL_KNOT_GOODS.map(matList).join(', ')}.`, '#ffcf6a');
  }
  if (st.ripe) wakePeatmaw(g, site);
  done(g, site, st.ripe ? 'rare' : 'pickup');
  return 'haul';
}

function done(g: Game, site: PlaceSite, sfx: 'pickup' | 'rare') {
  g.addFx('heal', site.x + 0.5, site.y + 0.5);
  g.emit('sfx', sfx);
  g.emit('inv');
  g.emit('places');
  g.checkGoals();
}

// ------------------------------------------------------------------ the Peatmaw

const MAW = new WeakMap<Game, Monster>();
/** Tiles from the pool within which a living player keeps the Peatmaw up. */
export const MAW_RANGE = 24;

/** The awake Peatmaw, if any (one at a time in the realm). */
export function peatmaw(g: Game): Monster | null {
  const m = MAW.get(g);
  return m && !m.dead ? m : null;
}

/**
 * Where a place's foe comes up (the Peatmaw, Old Rootgrubber): the open tile round the piece at (x, y) nearest to 1.5
 * tiles from the acting player, never within a tile of them (they would stand on it). Hemmed in, an open tile round the
 * player instead; failing that too, the tile the player clicks from. No rng.
 */
export function foeTile(g: Game, x: number, y: number): [number, number] {
  const p = g.p;
  const round = (cx: number, cy: number) => {
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (let dy = 1; dy >= -1; dy--)
      for (let dx = -1; dx <= 1; dx++) {
        const d = dist(p.x, p.y, cx + dx + 0.5, cy + dy + 0.5);
        if (d < 1 || Math.abs(d - 1.5) >= bd || !g.world.walkable(cx + dx, cy + dy)) continue;
        bd = Math.abs(d - 1.5);
        best = [cx + dx, cy + dy];
      }
    return best;
  };
  return round(x, y) ?? round(Math.floor(p.x), Math.floor(p.y)) ?? g.world.approachTile(x, y, p.x, p.y) ?? [x, y + 1];
}

/** It comes up beside whoever hauled, and after them. */
function wakePeatmaw(g: Game, site: PlaceSite) {
  if (peatmaw(g)) return;
  const [ax, ay] = foeTile(g, site.x, site.y);
  const m = g.spawnLoose(PEATMAW, PEATMAW_LEVEL, ax + 0.5, ay + 0.5);
  m.place = site.id;
  m.homeX = site.x + 0.5;
  m.homeY = site.y + 1.5;
  m.target = refOf(g);
  MAW.set(g, m);
  g.system(POOL_TALE.maw, '#ffb070');
  g.floatSeen(m.x, m.y - 1.2, 'GLORP!', '#ffb070', true);
}

/** From placesTick: with no living player above ground near its pool, the Peatmaw sinks back out of sight. */
export function poolTick(g: Game) {
  const m = peatmaw(g);
  if (!m) return;
  for (const a of g.roster) {
    const c = charOf(g, a);
    if (!a.rt.delve && c.hp > 0 && dist(c.x, c.y, m.homeX, m.homeY) <= MAW_RANGE) return;
  }
  m.dead = true;
  MAW.delete(g);
}
