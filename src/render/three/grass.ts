/**
 * Grass tufts in the 3D view: little voxel clumps of blades scattered over the grass and the marsh near the view,
 * leaning and waving with the gusts through the shared sway material (World3D `withSway`, with a steady lean). Where
 * they grow is a pure function of the tile (a hash), so they never swim as the camera moves, and they are placed again
 * only when the view leaves the window they were placed for. One instanced draw call, out of the shadow pass; none at
 * the lowest quality. Classic 2D has none.
 */
import * as THREE from 'three';
import { hash2, valueNoise } from '../../core/rng';
import { delveEntrance } from '../../game/dungeon';
import { MAP_H, MAP_W, T, type World } from '../../game/world';
import { soloLook } from '../litter';
import type { LookName } from '../realmlooks';
import { VS } from './consts';
import { voxelFromPixels } from './voxel';
import { groundOn } from './water';

/** The tuft window snaps to cells of this many tiles (and keeps a cell of margin around the view). */
export const TUFT_CELL = 4;
/** How hard tufts bend (World3D withSway: sideways move per (height above the base)², in tiles; bushes: 0.1). */
export const TUFT_SWAY = 0.8;
/** Their steady lean downwind, on top of the waving (in units of the wave's amplitude). */
export const TUFT_LEAN = 1;

/** Tufts per grass tile at an adaptive quality (0..3): none at the lowest, fewer at 1. */
/**
 * Tufts kept when zoomed far out (`viewTiles`: tiles in view): they are a few pixels tall there, and a wide view holds
 * thousands (~150 triangles each). Stepped, so a zoom in progress rebuilds them only at a few thresholds.
 */
export function tuftZoomK(viewTiles: number, was = 0): number {
  // a view near a step keeps the share it has: its tile count wavers by a few per cent as the camera moves, and the
  // tufts thinned and thickened with every pace
  if (was && (zoomShare(viewTiles / STEP_SLACK) === was || zoomShare(viewTiles * STEP_SLACK) === was)) return was;
  return zoomShare(viewTiles);
}
const STEP_SLACK = 1.07;
function zoomShare(viewTiles: number): number {
  return viewTiles <= 1500 ? 1 : viewTiles <= 2600 ? 0.75 : viewTiles <= 4000 ? 0.5 : 0.35;
}

export function tuftDensity(quality: number): number {
  return quality <= 0 ? 0 : quality === 1 ? 0.25 : quality === 2 ? 0.45 : 0.55;
}

/** Kinds of tuft (tuftMask codes): 0 none, then fresh grass, dark grass, marsh, dry (by the sand), and some lands' own. */
export const TUFT_GRASS = 1;
export const TUFT_DARK = 2;
export const TUFT_MARSH = 3;
export const TUFT_DRY = 4;
export const TUFT_HEATH = 5;
export const TUFT_BOG = 6;
export const TUFT_COLD = 7;
export const TUFT_STRAW = 8;
/** The tip colour of each kind of tuft (index: its code); the blades darken toward the root. */
export const TUFT_TIPS: readonly string[] = ['#000000', '#86b550', '#72a147', '#8c9a4f', '#ada360', '#8f7a92', '#7c8050', '#9aa88c', '#c2b268'];
/** A height by kind, on top of each tuft's own. */
export const TUFT_TALL: readonly number[] = [1, 1, 1, 1, 1, 0.7, 1.1, 0.7, 1.35];

/** The lands whose grass is their own (realmlooks.ts names). */
const LAND_TUFTS: Partial<Record<LookName, number>> = {
  heath: TUFT_HEATH, moor: TUFT_HEATH,
  marsh: TUFT_BOG, bog: TUFT_BOG, reeds: TUFT_BOG,
  tundra: TUFT_COLD, snow: TUFT_COLD, frost: TUFT_COLD,
  steppe: TUFT_STRAW, dunes: TUFT_STRAW, saltflat: TUFT_STRAW,
};

/** The kind of tuft a tile grows by its ground (0: none); grass and dark grass take their land's, where `look` has one. */
export function tuftKind(t: number, look?: LookName): number {
  if (t === T.SWAMP) return TUFT_MARSH;
  if (t !== T.GRASS && t !== T.DARKGRASS) return 0;
  return (look && LAND_TUFTS[look]) || (t === T.GRASS ? TUFT_GRASS : TUFT_DARK);
}

const masks = new WeakMap<World, Uint8Array>();

/**
 * Per tile of `w`, the kind of tuft that grows there (0: none). Only on grass and marsh, dry by the sand; never on
 * paths, water, sand, rock, the town's paving, under trees and rocks, nor where something stands or lies on the ground:
 * decor, gathering nodes, warrens, buildings and fields (with a tile of margin), camps and the Hollow Stair's mouth.
 * Built once per world.
 */
export function tuftMask(w: World): Uint8Array {
  let m = masks.get(w);
  if (m) return m;
  m = new Uint8Array(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      const i = y * MAP_W + x;
      const k = tuftKind(w.tiles[i], soloLook(w.zoneAt(x, y)));
      if (!k || w.solid[i]) continue;
      let dry = false;
      for (let dy = -1; dy <= 1 && !dry; dy++) for (let dx = -1; dx <= 1 && !dry; dx++) dry = w.tile(x + dx, y + dy) === T.SAND;
      m[i] = dry ? TUFT_DRY : k;
    }
  const mm = m;
  const clear = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(0, y0); y <= Math.min(MAP_H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(MAP_W - 1, x1); x++) mm[y * MAP_W + x] = 0;
  };
  for (const d of w.decor) clear(d.x, d.y, d.x, d.y);
  for (const i of w.nodeAt.keys()) m[i] = 0;
  for (const i of w.warrenAt.keys()) m[i] = 0;
  for (const st of w.stations) clear(st.bx - 1, st.by - 1, st.bx + st.w, st.by + st.h);
  for (const c of w.camps ?? []) clear(c.x - 1, c.y - 1, c.x + 2, c.y + 2);
  const [ex, ey] = delveEntrance(w);
  clear(ex - 2, ey - 2, ex + 2, ey + 2);
  masks.set(w, m);
  return m;
}

/**
 * Where tufts grow on a map with no whole-map mask (a chunked realm, R1.7): the kind per tile (0 none; `tuftMask`'s
 * rules, its ground in memory only), its tiles, its size, and a revision that changes as more of its ground comes.
 */
export interface TuftGround {
  readonly tuftGround: true;
  readonly mapW: number;
  readonly mapH: number;
  readonly rev: number;
  /** Set by `kind` when it met ground still on its way: only then does ground that comes later change the tufts. */
  holes: boolean;
  kind(x: number, y: number): number;
  tile(x: number, y: number): number;
}

/** How many tufts grow on tile (x, y) at `density` per tile. Tiles keep theirs as the density rises (a subset). */
export function tuftCount(x: number, y: number, density: number): number {
  const whole = Math.floor(density);
  return whole + (hash2(x, y, 9157) < density - whole ? 1 : 0);
}

/** Tufts gather: the ground under this value of a slow noise stays clear, the rest grows this many times as many. */
const CLEARING = 0.42;
const GATHERED = 1.6;

/** `tuftCount` gathered in clumps and clearings, about as many in all. */
export function tuftClump(x: number, y: number, density: number): number {
  return valueNoise(x / 5, y / 5, 641) < CLEARING ? 0 : tuftCount(x, y, density * GATHERED);
}

export interface TuftPlace {
  /** Its foot, in world tiles. */
  x: number;
  y: number;
  scale: number;
  /** Height multiplier on top of `scale`. */
  tall: number;
  /** Turn about the vertical (radians): a little either way, half of them also half a turn round (mirrored). */
  yaw: number;
  /** Brightness (≤ 1: a tint above white would glow). */
  shade: number;
  /** A straw-coloured tuft among the green. */
  dry: boolean;
}

/** Where tuft `k` of tile (x, y) stands (inside the tile, off its edges) and how it looks, into `out`. Pure. */
export function tuftPlace(x: number, y: number, k: number, out: TuftPlace): TuftPlace {
  const s = 31 + k * 17;
  out.x = x + 0.15 + 0.7 * hash2(x, y, s);
  out.y = y + 0.15 + 0.7 * hash2(x, y, s + 1);
  out.scale = 0.8 + 0.35 * hash2(x, y, s + 2);
  out.tall = 0.7 + 0.35 * hash2(x, y, s + 3);
  out.yaw = (hash2(x, y, s + 4) - 0.5) * 1.1 + (hash2(x, y, s + 7) < 0.5 ? Math.PI : 0);
  out.shade = 0.84 + 0.16 * hash2(x, y, s + 5);
  out.dry = hash2(x, y, s + 6) < 0.05;
  return out;
}

/** The terrain's height at a point (water.ts; re-exported here, where it started). */
export { groundOn };

/** A tuft's pixel art: a few blades in three greys (the instance colour makes them green), light tips, dark roots. */
export const TUFT_ART = [
  '.a....a..',
  '.b..a.b..',
  '..b.b.b.a',
  'a.bbbb.b.',
  '.ccccccc.',
];
const GREYS: Record<string, number> = { a: 255, b: 204, c: 150 };

/**
 * The tuft model: thin voxel blades (2 pixels deep, no contact or crease shading: the roots are drawn dark). The
 * bottoms are dropped (the view never sees them and tufts are many); the backs stay, a mirrored tuft shows them.
 */
export function tuftGeometry(): THREE.BufferGeometry {
  const h = TUFT_ART.length;
  const w = TUFT_ART[0].length;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const g = GREYS[TUFT_ART[y][x]];
      if (g !== undefined) d.set([g, g, g, 255], (y * w + x) * 4);
    }
  const full = voxelFromPixels(d, w, h, { maxHalf: 1, ao: false, crease: false });
  const p = full.getAttribute('position');
  const n = full.getAttribute('normal');
  const c = full.getAttribute('color');
  const keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) if (n.getY(i) > -0.5) keep.push(i);
  const pos = new Float32Array(keep.length * 9);
  const nrm = new Float32Array(keep.length * 9);
  const col = new Float32Array(keep.length * 9);
  keep.forEach((i, k) => {
    for (let j = 0; j < 3; j++) {
      const o = k * 9 + j * 3;
      pos.set([p.getX(i + j), p.getY(i + j), p.getZ(i + j)], o);
      nrm.set([n.getX(i + j), n.getY(i + j), n.getZ(i + j)], o);
      col.set([c.getX(i + j), c.getY(i + j), c.getZ(i + j)], o);
    }
  });
  full.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** More tufts than this are never placed (a very wide, zoomed-out view keeps its frame rate). */
const MAX_TUFTS = 16384;

/**
 * The tufts around the view: one instanced mesh (add `mesh` to the scene; it is swapped for a bigger one when the
 * window needs more room, so read it again after `update`).
 */
export class GrassTufts {
  mesh: THREE.InstancedMesh;
  /** Placements so far (tests and the perf probe). */
  builds = 0;
  private wx0 = 0;
  private wy0 = 0;
  private wx1 = -1;
  private wy1 = -1;
  private density = -1;
  private world: World | TuftGround | null = null;
  private rev = 0;
  private tile: (x: number, y: number) => number = () => 0;
  private at: TuftPlace = { x: 0, y: 0, scale: 1, tall: 1, yaw: 0, shade: 1, dry: false };
  private tips: THREE.Color[];
  private geo: THREE.BufferGeometry;

  constructor(
    private mat: THREE.Material,
    cap = 2048,
  ) {
    this.geo = tuftGeometry();
    this.tips = TUFT_TIPS.map((c) => new THREE.Color(c));
    this.mesh = this.make(cap);
  }

  private make(cap: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.setColorAt(0, this.tips[TUFT_GRASS]);
    m.castShadow = false; // low and many: they stay out of the shadow pass
    m.receiveShadow = true;
    m.frustumCulled = false; // the window already follows the view
    m.count = 0;
    m.visible = false;
    m.matrixAutoUpdate = false; // the tufts sit in their instance matrices: the mesh itself never moves
    return m;
  }

  /** Room for `n` instances, keeping the first `keep` (a bigger mesh replaces the old one in its parent). */
  private room(n: number, keep: number) {
    const old = this.mesh;
    if (n <= old.instanceMatrix.count) return;
    let cap = old.instanceMatrix.count;
    while (cap < n) cap *= 2;
    const m = this.make(Math.min(cap, MAX_TUFTS));
    (m.instanceMatrix.array as Float32Array).set((old.instanceMatrix.array as Float32Array).subarray(0, keep * 16));
    (m.instanceColor!.array as Float32Array).set((old.instanceColor!.array as Float32Array).subarray(0, keep * 3));
    const parent = old.parent;
    parent?.remove(old);
    parent?.add(m);
    old.dispose();
    this.mesh = m;
  }

  /**
   * Keep tufts over the tiles (x0, y0)-(x1, y1) of `w` (null: none, e.g. below ground) at `density` per grass tile
   * (0: none). Cheap when nothing changed: the window is placed again only when the view leaves it (or shrank well
   * inside it), the world or the density changed.
   */
  update(w: World | TuftGround | null, x0: number, y0: number, x1: number, y1: number, density: number) {
    const m = this.mesh;
    if (!w || density <= 0) {
      m.visible = false;
      this.world = null;
      this.density = 0;
      return;
    }
    const C = TUFT_CELL;
    const fits =
      x0 >= this.wx0 && y0 >= this.wy0 && x1 <= this.wx1 && y1 <= this.wy1 &&
      this.wx1 - this.wx0 <= x1 - x0 + 4 * C && this.wy1 - this.wy0 <= y1 - y0 + 4 * C;
    const rev = 'tuftGround' in w ? w.rev : 0;
    if (fits && w === this.world && density === this.density && rev === this.rev) {
      m.visible = m.count > 0;
      return;
    }
    if (w !== this.world) this.tile = (x, y) => w.tile(x, y);
    this.world = w;
    this.rev = rev;
    this.density = density;
    this.wx0 = Math.floor(x0 / C) * C - C;
    this.wy0 = Math.floor(y0 / C) * C - C;
    this.wx1 = Math.ceil(x1 / C) * C + C;
    this.wy1 = Math.ceil(y1 / C) * C + C;
    this.place(w, density);
  }

  private place(w: World | TuftGround, density: number) {
    this.builds++;
    const ground = 'tuftGround' in w ? w : null;
    if (ground) ground.holes = false;
    const mask = ground ? null : tuftMask(w as World);
    const p = this.at;
    let n = 0;
    const ty0 = Math.max(0, this.wy0);
    const ty1 = Math.min(ground ? ground.mapH : MAP_H, this.wy1);
    const tx0 = Math.max(0, this.wx0);
    const tx1 = Math.min(ground ? ground.mapW : MAP_W, this.wx1);
    for (let y = ty0; y < ty1; y++)
      for (let x = tx0; x < tx1; x++) {
        const kind = mask ? mask[y * MAP_W + x] : ground!.kind(x, y);
        if (!kind) continue;
        const count = tuftClump(x, y, density);
        for (let k = 0; k < count; k++) {
          if (n >= this.mesh.instanceMatrix.count) {
            if (n >= MAX_TUFTS) break;
            this.room(n + 1, n);
          }
          tuftPlace(x, y, k, p);
          const a = this.mesh.instanceMatrix.array as Float32Array;
          const o = n * 16;
          const cs = Math.cos(p.yaw) * p.scale;
          const sn = Math.sin(p.yaw) * p.scale;
          // turned about the vertical, scaled, stretched like every standing model, its foot on the terrain
          a[o] = cs;
          a[o + 1] = 0;
          a[o + 2] = -sn;
          a[o + 3] = 0;
          a[o + 4] = 0;
          a[o + 5] = p.scale * p.tall * TUFT_TALL[kind] * VS;
          a[o + 6] = 0;
          a[o + 7] = 0;
          a[o + 8] = sn;
          a[o + 9] = 0;
          a[o + 10] = cs;
          a[o + 11] = 0;
          a[o + 12] = p.x;
          a[o + 13] = groundOn(this.tile, p.x, p.y);
          a[o + 14] = p.y;
          a[o + 15] = 1;
          const tip = this.tips[p.dry ? TUFT_DRY : kind];
          const c = this.mesh.instanceColor!.array as Float32Array;
          c[n * 3] = tip.r * p.shade;
          c[n * 3 + 1] = tip.g * p.shade;
          c[n * 3 + 2] = tip.b * p.shade;
          n++;
        }
      }
    const m = this.mesh;
    m.count = n;
    m.visible = n > 0;
    if (!n) return;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, n * 16);
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor!.clearUpdateRanges();
    m.instanceColor!.addUpdateRange(0, n * 3);
    m.instanceColor!.needsUpdate = true;
  }
}
