import { ELITE_BASE } from '../data/elites';
import { SITE_RANGE } from '../data/seasonwork';
import { dist } from '../core/util';
import type { Game } from './game';
import { TOWN_SITE } from './ropes';
import { seasonOn } from './seasonsave';
import { residentsTown } from './townkit';
import type { GameWorld } from './worldlike';
import { YARD_RANGE } from './works';
import { T } from './world';

/**
 * Where the season's work stands (docs/design/works2.md section 7): one place for the sim, both views, the hover and the sound.
 * Solo: open, calm ground near the Mason's Yard, looked for as render/workstages.ts `workSites` does, clear of the Waystone. Realm:
 * a tile of the residents' town, open yard ground. Not solid: no path changes, and no die is thrown.
 */
export interface SeasonSite {
  /** The tile its foot is on. */
  x: number;
  y: number;
}

const SITES = new WeakMap<GameWorld, SeasonSite | null>();

/**
 * The nearest open ground to (ax, ay), `wide` tiles clear on each side and `up` rows behind, at least `from` tiles off; never over
 * `not`. `front` rows before it are open too, with no tree, rock or marker (a bush is low): the camera looks from there, and one would hide the work.
 * `fit` has the last word on a tile that is free.
 */
function open(w: GameWorld, ax: number, ay: number, wide: number, up: number, from: number, roadside: boolean, front = 0, not?: SeasonSite | null, fit?: (x: number, y: number) => boolean): SeasonSite | null {
  const used = new Set<number>();
  const low = new Set<number>();
  for (const d of w.decor) (d.kind === 'bush' || d.kind === 'flower' ? low : used).add(w.idx(d.x, d.y));
  for (const n of w.nodes) used.add(w.idx(Math.floor(n.x), Math.floor(n.y)));
  const road = (x: number, y: number) => {
    const t = w.tile(x, y);
    return t === T.ROAD || t === T.BRIDGE;
  };
  const nearRoad = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (road(x + dx, y + dy)) return true;
    return false;
  };
  const free = (x: number, y: number) => {
    for (let ty = y - up; ty <= y; ty++)
      for (let tx = x - wide; tx <= x + wide; tx++) {
        if (!w.walkable(tx, ty) || used.has(w.idx(tx, ty)) || low.has(w.idx(tx, ty)) || road(tx, ty) || w.tile(tx, ty) === T.FLOOR) return false;
        if (not && Math.abs(tx - not.x) <= 1 && (ty === not.y || ty === not.y - 1)) return false;
        if (w.stations.some((s) => tx >= s.bx - 1 && tx <= s.bx + s.w && ty >= s.by - 1 && ty <= s.by + s.h + 1)) return false;
        if (w.inOutpost(tx, ty) || w.inCroft(tx, ty) || w.outpostAt(tx, ty)) return false;
      }
    for (let ty = y + 1; ty <= y + front; ty++) for (let tx = x - wide; tx <= x + wide; tx++) if (!w.walkable(tx, ty) || used.has(w.idx(tx, ty))) return false;
    return !fit || fit(x, y);
  };
  let best: SeasonSite | null = null;
  let bestD = Infinity;
  const R = roadside ? 7 : 12;
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const x = ax + dx;
      const y = ay + dy;
      const d = Math.hypot(dx, dy) + (roadside && !nearRoad(x, y) ? 3 : 0);
      if (d < from || d >= bestD || !free(x, y)) continue;
      best = { x, y };
      bestD = d;
    }
  return best;
}

/** The Brindle Waystone's tile, as `workSites` finds it (the game does not import the renderer; tests/seasonwork-save.test.ts holds the two together). */
export function waystoneSite(w: GameWorld): SeasonSite | null {
  const yard = w.stations.find((s) => s.id === 'yard');
  return yard ? open(w, yard.x, yard.y + 1, 0, 1, 2, true) : null;
}

/** How far a beast strays from where it comes up (three tiles each way), and how far the hands on the ropes stand from the work. */
const STRAY = 3 * Math.SQRT2;
const ROPES_REACH = 4;
/** How far a camp or a warren's raiders are felt: their stray, the widest eye among them, and a tile or two of muster. */
const LAIR_REACH = STRAY + 7;

/**
 * Ground a newcomer can stand on for a whole raising: nothing that hunts comes near enough to see the ropes (an elite of any
 * kind sees `minAggro` tiles), and it is quiet ground all about, where no beast starts a fight (so a grazing one risen as an elite does not either).
 */
function calmGround(g: Game): (x: number, y: number) => boolean {
  const w = g.world;
  const hunters = w.spawners.filter((s) => s.def.aggro > 0);
  const lairs = [...w.camps, ...w.warrens];
  return (x, y) => {
    if (hunters.some((s) => dist(s.x, s.y, x, y) < STRAY + Math.max(s.def.aggro, ELITE_BASE.minAggro) + ROPES_REACH)) return false;
    if (lairs.some((c) => dist(c.x, c.y, x, y) < LAIR_REACH + ROPES_REACH)) return false;
    for (let dy = -ROPES_REACH; dy <= ROPES_REACH; dy++)
      for (let dx = -ROPES_REACH; dx <= ROPES_REACH; dx++) if (!g.quietGround(x + dx + 0.5, y + dy + 0.5) && !w.safeAt(x + dx, y + dy)) return false;
    return true;
  };
}

/** The solo site: calm ground first, then an open view (two clear rows before it, or one). */
function soloSite(g: Game): SeasonSite | null {
  const w = g.world;
  const yard = w.stations.find((s) => s.id === 'yard');
  if (!yard) return null;
  const not = waystoneSite(w);
  const calm = calmGround(g);
  const at = (front: number, fit?: typeof calm) => open(w, yard.x, yard.y + 1, 2, 2, 3, false, front, not, fit);
  return at(2, calm) ?? at(1, calm) ?? at(1);
}

/** The site, or null (switch off, or a world without a place for it). */
export function seasonSite(g: Game): SeasonSite | null {
  if (!seasonOn(g)) return null;
  const w = g.world;
  let at = SITES.get(w);
  if (at !== undefined) return at;
  const town = residentsTown(g);
  if (g.chunked && !town) return null; // (not cached: the page may not know its towns yet)
  if (town) at = { x: town.x + TOWN_SITE[0], y: town.y + TOWN_SITE[1] };
  else at = soloSite(g);
  SITES.set(w, at);
  return at;
}

/** Is tile (tx, ty) on the work as it is drawn (its foot, the tile on each side, the row behind)? */
export function seasonSiteUnder(g: Game, tx: number, ty: number): SeasonSite | null {
  if (g.delve || !g.s.works?.season) return null;
  const s = seasonSite(g);
  return s && Math.abs(tx - s.x) <= 1 && ty <= s.y && ty >= s.y - 1 ? s : null;
}

/** Is the acting player where the season's work can be fed and its crew called: at the Yard's door or by the site? */
export function nearSeasonWork(g: Game): boolean {
  if (g.delve || !seasonOn(g)) return false;
  return g.nearStation('yard', YARD_RANGE) || atSeasonSite(g);
}

/** By the site itself: where a rope is taken. */
export function atSeasonSite(g: Game): boolean {
  const s = g.delve ? null : seasonSite(g);
  return !!s && dist(g.p.x, g.p.y, s.x + 0.5, s.y + 0.5) <= SITE_RANGE;
}
