/**
 * The beasts of the wild between the towns (docs/design/wild2.md): one file each in `wild/`, met here by behaviors.ts and
 * sim.ts. `wild` ones (MonsterDef.wild) are placed by realm/wildhaunts.ts, in the server realm only.
 */
import type { MonsterDef } from '../data/monsters';
import { WILD_LANDS } from '../data/wildlands';
import type { Game, Monster, Ref } from './game';
import type { GameWorld } from './worldlike';
import type { Payee } from './shares';
import { cairnHit, cairnHours, cairnTaken, cairnTick, heaped } from './wild/cairn';
import { cutOff, denned, pilferDeath, pilferHit, pilferTaken, pilferTick } from './wild/pilfer';
import { wokenDeath, wokenTick } from './wild/wake';
import { yokedDeath, yokedHit, yokedTaken, yokedTick } from './wild/yoked';
import { stalk, waryDeath, waryHit, waryTaken, waryTick } from './wild/wary';

const STILL = new Map(WILD_LANDS.flatMap((d) => (d.still ? [[d.id, d.still] as const] : [])));
/** Is (x, y) in the clearing of a place where no beast starts a fight (WildLand.still)? */
export function stillAt(w: Pick<GameWorld, 'places'>, x: number, y: number): boolean {
  for (const p of w.places ?? []) {
    const r = STILL.get(p.id);
    if (r && Math.hypot(p.x + 0.5 - x, p.y + 0.5 - y) <= r) return true;
  }
  return false;
}

/** Per frame, before the ordinary chase and wander. True: it owned the frame. */
export function wildTick(g: Game, m: Monster, dt: number): boolean {
  if (m.woken && wokenTick(g, m)) return true;
  switch (m.def.behavior) {
    case 'wary':
      return waryTick(g, m, dt);
    case 'pilfer':
      return pilferTick(g, m, dt);
    case 'cairn':
      return cairnTick(g, m, dt);
    case 'yoked':
      return yokedTick(g, m, dt);
  }
  return false;
}

/** What a blow on it is multiplied by (0: nothing reaches it). */
export function wildTaken(g: Game, m: Monster): number {
  switch (m.def.behavior) {
    case 'wary':
      return waryTaken(g, m);
    case 'pilfer':
      return pilferTaken(g, m);
    case 'cairn':
      return cairnTaken(g, m);
    case 'yoked':
      return yokedTaken(g, m);
  }
  return 1;
}

/** After a blow, its target set; `fresh`: it had none before it. */
export function wildHit(g: Game, m: Monster, src: Ref, fresh: boolean): void {
  switch (m.def.behavior) {
    case 'wary':
      return waryHit(g, m, src, fresh);
    case 'pilfer':
      return pilferHit(g, m, src);
    case 'cairn':
      return cairnHit(g, m, src);
    case 'yoked':
      return yokedHit(g, m, src);
  }
}

/** It has fallen, and `pay` have been paid (as onRegionalDeath). */
export function wildDeath(g: Game, m: Monster, killer: Ref, pay: readonly Payee[]): void {
  if (m.woken) wokenDeath(g, m, killer, pay);
  if (m.def.behavior === 'pilfer') pilferDeath(g, m, killer, pay);
  else if (m.def.behavior === 'wary') waryDeath(g, m, pay);
  else if (m.def.behavior === 'yoked') yokedDeath(g, m);
}

// What an adventurer makes of one (Sim.attack, Sim.doFight, Folk.look), asked only of `wild` beasts.

/** Should one on its way to `m`, out of reach of it, stand still this frame? */
export const wildHold = (g: Game, who: { id: string; x: number; y: number }, m: Monster, wits: number): boolean => m.def.behavior === 'wary' && stalk(g, who, m, wits);

/** Where one on its way to `m` should walk instead of straight at it (null: at it). */
export const wildGoal = (g: Game, who: { id: string; x: number; y: number }, m: Monster, wits: number): { x: number; y: number } | null =>
  m.def.behavior === 'pilfer' ? cutOff(g, who, m, wits) : null;

/** Is there nothing to be had of it just now? They neither pick it nor go on with it. */
export const wildLeave = (_g: Game, m: Monster): boolean => denned(m) || heaped(m);

/** Is a haunt of this kind no errand at this hour (a cairn's, by day)? Asked before any of its beasts is there to look at. */
export const wildAbed = (g: Game, def: MonsterDef): boolean => def.behavior === 'cairn' && !cairnHours(g.wallClock());
