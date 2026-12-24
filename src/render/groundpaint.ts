/**
 * What each 2-pixel block of the ground is made of, for both painters (renderer.ts: the solo map's and the chunked realm's)
 * and both views (docs/design/look3.md, G1): the ground a border gives it (groundblend.ts), or the stone of a mountain
 * (crag.ts). It reads a chunk's tiles once; the painters ask it block by block. Pure, and a function of the place alone, so
 * that chunks painted apart meet. Runs only while a chunk is painted.
 */
import { hash2 } from '../core/rng';
import { T } from '../game/world';
import { bareAt, cragAmt, cragPlan, rimAt, SNOWY, type CragPlan } from './crag';
import { blendAt, mixedTile } from './groundblend';
import type { LookName } from './realmlooks';
import { frostOn } from './three/weather';

/** A ground as one number: its tile kind over its colour (0xRRGGBB). */
export const groundId = (kind: number, rgb: number): number => kind * 0x1000000 + rgb;
const COLD_BIT = 0x1000000;
const COLD: ReadonlySet<LookName> = new Set<LookName>(['snow', 'frost', 'tundra']);
/** A stone as one number: its colour, and whether snow lies on its high ground. */
export const stoneId = (rgb: number, look: LookName): number => rgb + (COLD.has(look) ? COLD_BIT : 0);
const SNOW_RGB = parseInt(SNOWY.slice(1), 16);
/** Which of the tiles round a cut corner lends its ground: south, west, east, north, then the corners. */
const LENDS = [7, 3, 5, 1, 6, 8, 0, 2];

/** What `mountainAt` asks of a world; `plan`: a chunked realm's, whose hubs' walls stand (and are walls) before their land is woven in and safe. */
interface Mountains {
  tile(x: number, y: number): number;
  safeAt(x: number, y: number): boolean;
  plan?: { hubs?(): readonly { x: number; y: number; safe: number }[] };
}
/** Is a wall tile a mountain's rock, and not a town's wall or house? */
export function mountainAt(world: unknown, x: number, y: number): boolean {
  const w = world as Mountains;
  if (w.tile(x, y) !== T.WALL || w.safeAt(x, y)) return false;
  const hubs = w.plan?.hubs?.();
  if (hubs) for (const h of hubs) if (Math.abs(x - h.x) < h.safe && Math.abs(y - h.y) < h.safe) return false;
  return true;
}

/**
 * Where the season's frost lies in a tile whose border runs through it: how much, then its 8 x 8 blocks by rows, 16 bits a
 * number. By the tile's place in its chunk, for such tiles alone; `RIMES` has it for each 3D ground painted.
 */
export type Rimes = Map<number, number[]>;
export const RIMES = new WeakMap<HTMLCanvasElement, Rimes>();

export interface GroundSource {
  /** `groundId` of a soft ground, -1 for what never spreads (water in the classic view, paving, walls, lava). */
  ground(x: number, y: number): number;
  /** Is it a mountain's rock (not a town's wall)? */
  rock(x: number, y: number): boolean;
  /** `stoneId` of a rock tile. */
  stone(x: number, y: number): number;
}

export class GroundPaint {
  /** The block last asked for: its tile kind and its colour. */
  kind = 0;
  rgb = 0;
  readonly crags: CragPlan;
  /** Filled as the blocks are asked for. */
  readonly rimes: Rimes = new Map();
  private rime: number[] | null = null;
  private readonly ids: Float64Array;
  /** The stones of the chunk's rock and of what touches it, asked once (NaN: not yet). */
  private readonly stones: Float64Array;
  private readonly near = new Float64Array(9);
  private readonly rocks = new Float64Array(9);
  private readonly cut = [0, 0, 0, 0];
  private x = 0;
  private y = 0;
  private depth = 0;
  private drop = 0;
  private open = -1;
  private mixed = false;
  private rockMix = false;

  /** The `n` x `n` tiles from (x0, y0). `flat`: the classic view, where a mountain shows its face and an outline. */
  constructor(private src: GroundSource, private x0: number, private y0: number, private n: number, private flat: boolean) {
    const w = n + 2;
    this.ids = new Float64Array(w * w);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) this.ids[j * w + i] = src.ground(x0 + i - 1, y0 + j - 1);
    this.stones = new Float64Array(w * w).fill(NaN);
    this.crags = cragPlan((x, y) => src.rock(x, y), (x, y) => this.id(x, y) >= 0, x0, y0, n);
  }
  private id(x: number, y: number): number {
    return this.ids[(y - this.y0 + 1) * (this.n + 2) + x - this.x0 + 1];
  }

  private stone(x: number, y: number): number {
    const k = (y - this.y0 + 1) * (this.n + 2) + x - this.x0 + 1;
    if (this.stones[k] !== this.stones[k]) this.stones[k] = this.crags.rock(x, y) ? this.src.stone(x, y) : -1;
    return this.stones[k];
  }

  /** Turns to a tile. False: every block of it is the tile's own plain ground, and `block` need not be asked. */
  tile(x: number, y: number): boolean {
    const { near, rocks, crags } = this;
    this.x = x;
    this.y = y;
    this.depth = crags.any ? crags.depth(x, y) : 0;
    let k = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near[k++] = this.id(x + i, y + j);
    this.mixed = mixedTile(near);
    this.rime = null;
    if (!this.flat && (this.mixed || this.depth)) this.meetFrost();
    if (!this.depth) return this.mixed;
    k = this.drop = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) rocks[k++] = this.stone(x + i, y + j);
    this.rockMix = mixedTile(rocks);
    crags.cut(x, y, this.cut);
    if (crags.depth(x - 1, y) < this.depth) this.drop |= 1;
    if (crags.depth(x, y + 1) < this.depth) this.drop |= 2;
    if (crags.depth(x + 1, y) < this.depth) this.drop |= 4;
    if (crags.depth(x, y - 1) < this.depth) this.drop |= 8;
    this.open = -1;
    for (const i of LENDS) if (this.open < 0 && near[i] >= 0) this.open = near[i];
    return true;
  }

  /** Notes the tile turned to if some of the grounds in it take the frost and some do not. */
  private meetFrost() {
    let most = 0, none = !!this.depth;
    for (const id of this.near) if (id >= 0) { const k = frostOn(Math.floor(id / 0x1000000)); if (k) most = Math.max(most, k); else none = true; }
    if (most && none) this.rimes.set((this.y - this.y0) * this.n + this.x - this.x0, (this.rime = [most, 0, 0, 0, 0]));
  }

  /** The block at pixel (px, py) of the tile turned to: sets `kind` and `rgb`, and gives its shade, or 0 for the usual grain of that kind. */
  block(px: number, py: number): number {
    const { x, y } = this;
    if (!this.depth || bareAt(this.cut, px, py)) {
      const id = this.depth ? this.open : this.near[this.mixed ? blendAt(this.near, x, y, px, py) : 4];
      this.kind = Math.floor(id / 0x1000000);
      this.rgb = id % 0x1000000;
      if (this.rime && frostOn(this.kind)) this.rime[1 + (py >> 2)] |= 1 << ((((py >> 1) & 1) << 3) + (px >> 1));
      return 0;
    }
    const own = this.rocks[this.rockMix ? blendAt(this.rocks, x, y, px, py) : 4];
    this.kind = T.WALL;
    this.rgb = own % COLD_BIT;
    if (this.flat && rimAt(this.cut, px, py)) return -0.45;
    const amt = cragAmt(this.depth, this.drop, own >= COLD_BIT, this.flat, x, y, px, py);
    if (amt !== 9) return amt || 0.001;
    this.rgb = SNOW_RGB;
    return (hash2(x * 8 + px, y * 8 + py, 5) - 0.5) * 0.06 || 0.001;
  }
}
