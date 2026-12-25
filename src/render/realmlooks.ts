// Realm 2.0 R1.6 (docs/design/map2.md §6): the colours of a chunked realm's ground. The big world's chunks carry a
// look per tile (realm/chunk.ts LOOKS: reeds, bog, salt flats, ash, cinders, slag, frost, heath...) under the tile
// kind; here each look wears its own shade of the tile kind's colour, so the lands read apart in classic 2D, on the 3D
// ground (the same painter) and in the colour tiles (one pixel a tile: the minimap and the stand-ins while a chunk is
// on its way). Pure data and maths, no DOM and no realm code: the chunk worker (realmworker.ts) and the solo bundle's
// renderer both import it. Solo never asks for a look (its World has no `lookAt`), so its colours are untouched.
import { T } from '../game/world';

/** The tile kinds' plain colours (the renderer's TILE_COLORS start from these). */
export const BASE_TILE_COLORS: Record<number, string> = {
  [T.GRASS]: '#4f7a3a',
  [T.DARKGRASS]: '#476f3a',
  [T.ROAD]: '#8a7552',
  [T.WATER]: '#38788a',
  [T.DEEP]: '#24566f',
  [T.SAND]: '#c9b67e',
  [T.SWAMP]: '#4b5a37',
  [T.ASH]: '#5b514b',
  [T.SNOW]: '#e2e9ee',
  [T.FLOOR]: '#7c746a',
  [T.WALL]: '#4a4440',
  [T.BRIDGE]: '#8a6a40',
  [T.ICE]: '#b5d8ec',
  [T.LAVA]: '#d5502a',
};

/** realm/chunk.ts LOOKS by name, in its order (append only there; a test pins this copy to it). */
export const LOOK_NAMES = [
  'sea', 'lake', 'river', 'beach', 'marsh', 'meadow', 'steppe', 'scrub', 'woods', 'forest', 'pinewood', 'heath', 'moor',
  'tundra', 'rock', 'snow', 'reeds', 'bog', 'thicket', 'saltflat', 'dunes', 'ash', 'cinder', 'slag', 'frost',
] as const;
export type LookName = (typeof LOOK_NAMES)[number];

/** A look's shade of each ground kind it can wear (the others keep the plain colour). */
interface LookShades {
  grass?: string;
  dark?: string;
  swamp?: string;
  sand?: string;
  ash?: string;
  snow?: string;
}

const SHADES: Partial<Record<LookName, LookShades>> = {
  woods: { dark: '#4a6339' },
  meadow: { grass: '#5a7a41', dark: '#4e6c3c' },
  steppe: { grass: '#6c7a44', dark: '#61703f' },
  scrub: { grass: '#66703f', dark: '#5a663a' },
  // under the trees: moss and old leaves, a step duller than any crown, so that the wood stands out from its floor
  forest: { grass: '#566e40', dark: '#4b603a' },
  thicket: { grass: '#4c6138', dark: '#415331' },
  pinewood: { grass: '#566849', dark: '#4b5c40' },
  // heather: a dusky mauve-brown
  heath: { grass: '#6a5c54', dark: '#5c4c4e' },
  moor: { grass: '#636646', dark: '#575a3e' },
  tundra: { grass: '#6b7864', snow: '#d5dddd' },
  // straw-green reed beds; black peat in the bog
  reeds: { grass: '#7a8848', swamp: '#5e693c' },
  marsh: { dark: '#45603a' },
  bog: { swamp: '#4a4532', dark: '#424c33' },
  dunes: { sand: '#d3b97b' },
  saltflat: { sand: '#d8d5c8' },
  rock: { ash: '#6b6863' },
  ash: { ash: '#77716b' },
  cinder: { ash: '#4a413d' },
  slag: { ash: '#5f4638' },
  frost: { snow: '#cbdbe6' },
};

const kindKey = (t: number): keyof LookShades | null =>
  t === T.GRASS ? 'grass' : t === T.DARKGRASS ? 'dark' : t === T.SWAMP ? 'swamp' : t === T.SAND ? 'sand' : t === T.ASH ? 'ash' : t === T.SNOW ? 'snow' : null;

/** `look * 16 + tile kind` -> the colour (the plain one where the look has no shade of its own). */
const LOOK_TILE: string[] = [];
for (let l = 0; l < LOOK_NAMES.length; l++)
  for (let t = 0; t < 16; t++) {
    const k = kindKey(t);
    LOOK_TILE[l * 16 + t] = (k && SHADES[LOOK_NAMES[l]]?.[k]) || BASE_TILE_COLORS[t] || '#000000';
  }

/** The colour a tile of kind `t` wears on ground of look `look` (chunk.ts LOOKS index; -1 or unknown: the plain one). */
export function lookTileColor(look: number, t: number): string {
  return (look >= 0 && look < LOOK_NAMES.length ? LOOK_TILE[look * 16 + t] : undefined) ?? BASE_TILE_COLORS[t] ?? '#000000';
}

/** LOOK_TILE as packed 0xRRGGBB, for the colour tiles. */
const LOOK_RGB = Int32Array.from(LOOK_TILE, (c) => parseInt(c.slice(1), 16));

/** Decor drawn into a colour tile (chunk.ts DECOR_KINDS order): trees darken it, rocks pale it, a town's houses and walls stand out on it, the small ones do not. */
const DECOR_RGB: (number | null)[] = [null, 0x2d5226, 0x2a4c2e, null, 0x8a8680, null, 0x4e3e30, 0x4a6660, null, null, 0x6b4a38];

/** Pixels on a colour tile's side: one a tile of a generation chunk. */
export const TILE_PX = 64;
/** Pixels on a coarse colour tile's side (from the plan's looks alone, before the chunk is made): one per 4 x 4 tiles. */
export const COARSE_PX = 16;

/**
 * A generation chunk's colour tile (RGBA, 64 x 64, one pixel a tile) from its packed bytes: `td` (tile kind low 4
 * bits, decor high 4) and `ls` (look low 5 bits, solid bit 7), as realm/chunkstore.ts packs them.
 */
export function colourTile(td: Uint8Array, ls: Uint8Array, out = new Uint8ClampedArray(TILE_PX * TILE_PX * 4)): Uint8ClampedArray {
  for (let k = 0; k < TILE_PX * TILE_PX; k++) {
    const t = td[k] & 15;
    const d = td[k] >> 4;
    const look = ls[k] & 31;
    const c = DECOR_RGB[d] ?? (look < LOOK_NAMES.length ? LOOK_RGB[look * 16 + t] : 0);
    // a little per-tile grain, so a field of one colour still reads as ground
    const j = (Math.imul(k, 2654435761) >>> 28) - 8;
    const o = k * 4;
    out[o] = ((c >> 16) & 255) + j;
    out[o + 1] = ((c >> 8) & 255) + j;
    out[o + 2] = (c & 255) + j;
    out[o + 3] = 255;
  }
  return out;
}

/** The colour a look shows from afar (its usual ground), for the coarse tiles. */
export const COARSE_KIND: Record<LookName, number> = {
  sea: T.DEEP,
  lake: T.WATER,
  river: T.WATER,
  beach: T.SAND,
  dunes: T.SAND,
  saltflat: T.SAND,
  marsh: T.SWAMP,
  bog: T.SWAMP,
  reeds: T.GRASS,
  meadow: T.GRASS,
  steppe: T.GRASS,
  scrub: T.GRASS,
  heath: T.GRASS,
  woods: T.DARKGRASS,
  forest: T.DARKGRASS,
  thicket: T.DARKGRASS,
  pinewood: T.DARKGRASS,
  moor: T.GRASS,
  tundra: T.GRASS,
  snow: T.SNOW,
  frost: T.SNOW,
  rock: T.ASH,
  ash: T.ASH,
  cinder: T.ASH,
  slag: T.ASH,
};

/**
 * A coarse colour tile (RGBA, 16 x 16) from the plan's looks alone: `lookAt(x, y)` is the look's name at a tile (the
 * plan's `biomeAt`, ~1.5 ms a chunk in the worker), sampled at the middle of each 4 x 4 block of chunk (cx, cy).
 */
export function coarseTile(cx: number, cy: number, lookAt: (x: number, y: number) => string, out = new Uint8ClampedArray(COARSE_PX * COARSE_PX * 4)): Uint8ClampedArray {
  const step = TILE_PX / COARSE_PX;
  for (let j = 0; j < COARSE_PX; j++)
    for (let i = 0; i < COARSE_PX; i++) {
      const name = lookAt(cx * TILE_PX + i * step + 2, cy * TILE_PX + j * step + 2) as LookName;
      const l = LOOK_NAMES.indexOf(name);
      const c = l < 0 ? 0x24566f : LOOK_RGB[l * 16 + COARSE_KIND[name]];
      const o = (j * COARSE_PX + i) * 4;
      out[o] = (c >> 16) & 255;
      out[o + 1] = (c >> 8) & 255;
      out[o + 2] = c & 255;
      out[o + 3] = 255;
    }
  return out;
}

/** A chunked realm's colour tiles and chunk stream as the renderer sees them (realmstream.ts; set by main.ts). */
export interface RealmTiles {
  /** Bumped when a colour tile comes or improves. */
  readonly rev: number;
  /** The colour tile of generation chunk `id` (cy * 32 + cx): 64 px, or 16 px from the plan's looks alone; null if none. */
  tile(id: number): HTMLCanvasElement | null;
  /**
   * Every frame: take in what was made off the frame (within a small budget) and ask for the chunks round the player,
   * ahead of them and over the view (`view`, and the minimap's window `mini`: x0, y0, x1, y1 in tiles).
   */
  pump(px: number, py: number, dt: number, view: readonly [number, number, number, number], mini?: readonly [number, number, number, number]): void;
}

/** Danger of a district's band against the player's level (map2 §7): 0 calm, 1 fair, 2 hard. */
export function dangerOf(band: readonly [number, number], level: number): 0 | 1 | 2 {
  if (band[0] > level + 5) return 2;
  if (band[1] > level) return 1;
  return 0;
}
