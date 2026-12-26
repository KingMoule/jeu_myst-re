/**
 * One beast called up at a place (docs/design/wild2.md, release 2): by the Three-Door Sett and the Miscounted Row.
 * It stands there for whoever is at it, no haunt's and no hunt's: never saved, never back once it is gone, and nobody is
 * paid when it goes by itself. One at a time at a place.
 */
import { dist } from '../../core/util';
import { MONSTER } from '../../data/monsters';
import { levelForXp } from '../../data/skills';
import { charOf } from '../actor';
import type { Game, Monster } from '../game';
import { rouse } from './cairn';
import { pickUp } from './pilfer';

/** Seconds it stays with nobody at it, and how near a player who may fight it is at it. */
export const WAKE_STAY = 40;
export const WAKE_NEAR = 14;

/** The one that is up at a place, if one is. */
export function wokenAt(g: Game, place: string): Monster | undefined {
  for (const m of g.monsters) if (!m.dead && m.woken?.place === place) return m;
  return undefined;
}

/** The middle of the open tile nearest to (x, y), or (x, y) itself where nothing stands. */
function openBy(g: Game, x: number, y: number): [number, number] {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (g.world.walkable(tx, ty)) return [x, y];
  for (let k = 1; k <= 4; k++)
    for (let dy = k; dy >= -k; dy--)
      for (let dx = -k; dx <= k; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === k && g.world.walkable(tx + dx, ty + dy)) return [tx + dx + 0.5, ty + dy + 0.5];
  return [x, y];
}

/**
 * Calls up one of `kind` at (x, y); if one is up at `place` already, that one, and no other. `worn`: the share of its life
 * it comes without. A pilferer is cornered from its first tick, a cairn starts to shake itself out at once, ring first.
 */
export function wakeWild(g: Game, kind: string, x: number, y: number, place: string, level: number, worn = 0): Monster {
  const up = wokenAt(g, place);
  if (up) return up;
  const m = g.spawnLoose(MONSTER[kind], level, ...openBy(g, x, y));
  m.woken = { place, until: g.now + WAKE_STAY };
  m.hp = Math.ceil(m.maxHp * (1 - worn));
  if (m.def.behavior === 'pilfer') pickUp(g, m);
  else if (m.def.behavior === 'cairn') {
    m.heaped = true;
    rouse(g, m);
  }
  return m;
}

/** Why the acting player had better not: nothing more than 12 levels over them fights them (`fitToFight`), and the day would be spent. */
export function tooStrong(g: Game, level: number): string | undefined {
  const least = level - 12;
  return levelForXp(g.p.xp.combat) < least ? `What is up here today would not look at you below combat level ${least}.` : undefined;
}

/** Is a player near who may fight it, or an adventurer whom it fights? */
function atIt(g: Game, m: Monster): boolean {
  const roster = g.roster;
  for (let i = 0; i < roster.length; i++) {
    const c = charOf(g, roster[i]);
    if (c.hp > 0 && dist(m.x, m.y, c.x, c.y) <= WAKE_NEAR && g.fitToFight(roster[i], m)) return true;
  }
  return m.target !== null && !g.byRef.has(m.target);
}

/** Each tick, before its kind's own. True: nobody has been at it for WAKE_STAY seconds, and it is gone. */
export function wokenTick(g: Game, m: Monster): boolean {
  const w = m.woken!;
  if (atIt(g, m)) {
    w.until = g.now + WAKE_STAY;
    return false;
  }
  if (g.now < w.until) return false;
  m.dead = true;
  g.addFx('dig', m.x, m.y);
  return true;
}
