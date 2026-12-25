// What of the open ground one can speak of standing by it: a boulder, a bed of reeds. Read from the world, cached; no dice.
import type { GameWorld } from './worldlike';

export type Scene = 'boulder' | 'reeds';
const KIND: Partial<Record<string, Scene>> = { rock: 'boulder', reed: 'reeds' };
/** How near they stand (tiles), and how many reeds make a bed of them. */
const BY = 3;
const BED = 4;
const SEEN = new WeakMap<GameWorld, { rev: number | undefined; at: Map<number, Scene> }>();
const key = (x: number, y: number) => y * 65536 + x;

/** The scenery's kind on a tile, in either world. */
function kindAt(w: GameWorld): (x: number, y: number) => Scene | undefined {
  const realm = w.decorAt?.bind(w);
  if (realm) return (x, y) => KIND[realm(x, y)];
  let seen = SEEN.get(w);
  if (!seen || seen.rev !== w.layoutRev) {
    SEEN.set(w, (seen = { rev: w.layoutRev, at: new Map() }));
    for (const d of w.decor) if (KIND[d.kind]) seen.at.set(key(Math.floor(d.x), Math.floor(d.y)), KIND[d.kind]!);
  }
  const at = seen.at;
  return (x, y) => at.get(key(x, y));
}

/** A boulder or a bed of reeds a few steps from (x, y); null when neither is. */
export function sceneBy(w: GameWorld, x: number, y: number): Scene | null {
  const kind = kindAt(w);
  let reeds = 0;
  let stone = false;
  for (let j = Math.floor(y) - BY; j <= Math.floor(y) + BY; j++)
    for (let i = Math.floor(x) - BY; i <= Math.floor(x) + BY; i++) {
      const k = kind(i, j);
      if (k === 'reeds') reeds++;
      else if (k) stone = true;
    }
  return reeds >= BED ? 'reeds' : stone ? 'boulder' : null;
}
