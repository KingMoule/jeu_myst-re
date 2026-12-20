// Realm 2.0 R1.8 (docs/design/map2.md §6, §9): the explored mask, the world map's fog. One bit per generation chunk
// (32 x 32 chunks of 64 x 64 tiles: 1,024 bits, 128 bytes), set as the character comes within EXPLORE_RADIUS tiles of
// a chunk; saved with the character as base64 (`realm2.explored` of their `PlayerWorld`, S3.3: the GameState's for the
// first actor; optional and realm-only: the solo game never calls this). The dev harness keeps it in its memory-only
// save; the server persists it with the character.
// DOM-free and tiny (it rides in the solo bundle with game.ts, which calls it on chunked realms only).
import type { GameState } from '../state';

/** Generation chunks on the realm's side, and a chunk's side in tiles (map2 §2.1). */
export const EXPLORE_CN = 32;
export const EXPLORE_CHUNK = 64;
/** Bytes of the mask (map2 §9: 128 bytes). */
export const EXPLORE_BYTES = (EXPLORE_CN * EXPLORE_CN) >> 3;
/** A chunk counts as explored once the character has been this close to it (tiles: about what the view shows). */
export const EXPLORE_RADIUS = 48;

/** The decoded mask of a state, kept with the base64 it came from (re-decoded if something else wrote the field). */
const CACHE = new WeakMap<Owner, { b64: string | undefined; bits: Uint8Array }>();
/** Whatever holds a character's mask: a `PlayerWorld` (S3.3), or a whole GameState (the client's map, tests). */
type Owner = Pick<GameState, 'realm2'>;

export function decodeMask(b64: string | undefined): Uint8Array {
  const out = new Uint8Array(EXPLORE_BYTES);
  if (!b64) return out;
  try {
    const raw = atob(b64);
    for (let i = 0; i < Math.min(raw.length, EXPLORE_BYTES); i++) out[i] = raw.charCodeAt(i);
  } catch {
    // a damaged field is an empty memory (never a broken load)
  }
  return out;
}

export function encodeMask(bits: Uint8Array): string {
  let s = '';
  for (let i = 0; i < EXPLORE_BYTES; i++) s += String.fromCharCode(bits[i] ?? 0);
  return btoa(s);
}

/** The character's explored mask (read only: change it through markExplored). */
export function exploredMask(s: Owner): Uint8Array {
  const b64 = s.realm2?.explored;
  const c = CACHE.get(s);
  if (c && c.b64 === b64) return c.bits;
  const bits = decodeMask(b64);
  CACHE.set(s, { b64, bits });
  return bits;
}

export const isExplored = (bits: Uint8Array, id: number): boolean => id >= 0 && id < EXPLORE_CN * EXPLORE_CN && (bits[id >> 3] & (1 << (id & 7))) !== 0;

/** Chunks explored (of 1,024). */
export function exploredCount(bits: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < EXPLORE_BYTES; i++) for (let v = bits[i]; v; v &= v - 1) n++;
  return n;
}

/**
 * Mark the chunks within EXPLORE_RADIUS tiles of (x, y) as explored. Returns true when one was new (the field is then
 * written back). Cheap: at most four chunks are looked at, and nothing is written when nothing changed.
 */
export function markExplored(s: Owner, x: number, y: number, radius = EXPLORE_RADIUS): boolean {
  const bits = exploredMask(s);
  const max = EXPLORE_CN * EXPLORE_CHUNK;
  const c0 = Math.max(0, Math.floor((x - radius) / EXPLORE_CHUNK));
  const c1 = Math.min(EXPLORE_CN - 1, Math.floor((Math.min(max - 1, x + radius)) / EXPLORE_CHUNK));
  const d0 = Math.max(0, Math.floor((y - radius) / EXPLORE_CHUNK));
  const d1 = Math.min(EXPLORE_CN - 1, Math.floor((Math.min(max - 1, y + radius)) / EXPLORE_CHUNK));
  let changed = false;
  for (let cy = d0; cy <= d1; cy++)
    for (let cx = c0; cx <= c1; cx++) {
      const id = cy * EXPLORE_CN + cx;
      if (isExplored(bits, id)) continue;
      // the circle reaches the chunk's square
      const nx = Math.max(cx * EXPLORE_CHUNK, Math.min(x, (cx + 1) * EXPLORE_CHUNK));
      const ny = Math.max(cy * EXPLORE_CHUNK, Math.min(y, (cy + 1) * EXPLORE_CHUNK));
      if ((nx - x) * (nx - x) + (ny - y) * (ny - y) > radius * radius) continue;
      bits[id >> 3] |= 1 << (id & 7);
      changed = true;
    }
  if (changed) {
    const b64 = encodeMask(bits);
    s.realm2 = { ...(s.realm2 ?? {}), explored: b64 };
    CACHE.set(s, { b64, bits });
  }
  return changed;
}
