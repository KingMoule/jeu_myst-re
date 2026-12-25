/**
 * Town buildings in 3D. Houses are real boxes with gabled roofs; their front wall wears the 2D facade (door, windows,
 * awnings: whatever drawBuilding paints), so a new station gets a 3D house for free. Boards are voxelized from their
 * 2D art; the runestone is a dais with standing stones. Heights are in screen tiles (x VS for world units).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Station } from '../../game/world';
import { TS, VS } from './consts';
import { voxelGeometry } from './voxel';
import { cellUV, packAtlas, paintAtlas } from './atlas';
import { paintMark, townMark } from '../towncraft';

export type Look = { roof: string; wall: string; trim: string };
export const FACADE_PAD_X = 4;
export const FACADE_PAD_TOP = 14;
export const FACADE_PAD_BOTTOM = 12;

const BOARDS = new Set(['board', 'contracts', 'scorch_board']);
/** Scorchwell's Steaming Well (Outpost 2): a stone ring round a hot spring under a timber frame, built here. */
const WELL = 'scorch_well';
/** Its stone ring's height (screen tiles) and where the steam rises from. */
const WELL_RING = 0.38;
/** Stations that lie flat in the ground (their pieces, if any, are sprites): the Tilled Field, the player's croft. */
const FLAT = new Set(['field', 'homestead']);
/** Stations built as houses: their footprint shades the ground around it (world3d contact shading). */
export const castsContactShade = (st: Station) => !FLAT.has(st.id) && st.id !== 'runestone' && !BOARDS.has(st.id);
/** Stations that are no house: no windows, no wall top. */
const notHouse = (st: Station) => FLAT.has(st.id) || st.id === 'runestone' || BOARDS.has(st.id) || st.id === WELL;

export const isBoard = (st: Station) => BOARDS.has(st.id);
export const isFlat = (st: Station) => FLAT.has(st.id);
export const isHouse = (st: Station) => !notHouse(st);

export function houseDims(st: Station) {
  return { wall: Math.max(0.7, st.h * 0.45), rise: Math.max(0.5, st.h * 0.34) };
}

export type Rect = { x: number; y: number; w: number; h: number };

/** Chimneys by station: x offset from the left (positive) or right (negative) wall, extra height, color. */
const CHIMNEYS: Record<string, { dx: number; h: number; color: string }> = {
  forge: { dx: -0.65, h: 0.75, color: '#3a3634' },
  hearth: { dx: 0.55, h: 0.55, color: '#5a4030' },
  // the Trophy Lodge's curing smoke
  lodge: { dx: -0.69, h: 0.4, color: '#4a3a2a' },
  // the Tannery's bark boil
  tannery: { dx: -0.69, h: 0.35, color: '#4a3a2a' },
};

/** Which look a townsfolk's house wears (by where it stands), and whether its hearth is lit. */
export const houseStyle = (st: Station): number => ((st.bx * 31 + st.by * 17) >>> 1) & 0xff;
export const houseSmokes = (st: Station): boolean => houseStyle(st) % 2 === 0;

/** The chimney of a house, with its top in three.js space (smoke rises from there), or null. */
export function chimneyOf(st: Station): { x: number; z: number; top: number; h: number; color: string } | null {
  // (the well has no chimney: its steam rises off the water, white)
  if (st.id === WELL) return { x: st.bx + st.w / 2, z: st.by + st.h / 2, top: WELL_RING * VS, h: 0, color: '#e8eef0' };
  const c = CHIMNEYS[st.id === 'house' && houseSmokes(st) ? 'hearth' : st.id];
  if (!c) return null;
  const { wall, rise } = houseDims(st);
  const Hw = wall * VS;
  const R = rise * VS;
  const x = c.dx < 0 ? st.bx + st.w + c.dx : st.bx + c.dx;
  const z = (st.by + 0.2 + st.by + st.h) / 2 - 0.25;
  return { x, z, top: Hw + R * 0.7 + c.h + 0.05, h: c.h, color: c.color };
}

/**
 * The window panes on a house's front wall, in facade pixels from the building's top-left (as drawBuilding paints
 * them). They glow warm after dusk. Empty for anything that is not a house.
 */
export function houseWindows(st: Station): Rect[] {
  if (notHouse(st)) return [];
  const W = st.w * TS;
  const roofH = Math.floor(st.h * TS * 0.55);
  // the market's striped awning hangs over the top row of its panes
  const y = roofH + (st.id === 'market' ? 5 : 4);
  const h = st.id === 'market' ? 4 : 5;
  const panes = [
    { x: 6, y, w: 6, h },
    { x: W - 12, y, w: 6, h },
  ];
  // the Trophy Lodge stretches a hide on a frame where its second window would be, the Tannery hangs hides to dry
  return st.id === 'lodge' || st.id === 'tannery' ? panes.slice(0, 1) : panes;
}

/** Height (screen tiles) of the top of a station's model: where its name label goes. */
export function stationTop(st: Station): number {
  if (st.id === 'field') return 0.3;
  // the croft's name floats over its cottage's roof
  if (st.id === 'homestead') return 2.6;
  if (st.id === 'runestone') return 1.1;
  if (st.id === WELL) return 1.45;
  if (BOARDS.has(st.id)) return (st.h * TS + 12) / TS;
  const d = houseDims(st);
  return d.wall + d.rise;
}

/**
 * How far behind its footprint's front edge a board stands. Its 2D posts reach half a tile below the footprint, but
 * stood there in 3D the Contract Board was half hidden behind the Workbench's back roof (and seen through it, faded,
 * while the player used it): it stands in its own tile instead, as solid as the footprint the player walks around.
 */
const BOARD_BACK = 0.45;

/** The depth (world y) of a board's upright face. */
export function boardZ(st: Station): number {
  return st.by + st.h - BOARD_BACK;
}

/** How far (tiles) the player's feet must be under a building's top on screen before it fades: a toe is no reason. */
export const FADE_COVER = 0.3;

/**
 * Where a station's silhouette tops out on screen, as a ground depth (a height of h tiles at depth y shows at y - h):
 * a house's back eave (the camera sees its back slope), anything else its top over the plane it stands in.
 */
export function silhouetteTop(st: Station): number {
  if (BOARDS.has(st.id)) return boardZ(st) - stationTop(st);
  if (notHouse(st)) return st.by + st.h / 2 - stationTop(st);
  return st.by + 0.02 - houseDims(st).wall;
}

/**
 * Whether a building hides the player standing at (px, py), so it should turn see-through: the player is behind its
 * front, within its width, and its feet are well under the building's top on screen. A player above the roof line
 * (north of it on screen) is in plain sight, and fading the building then only washed out what stood behind it.
 */
export function hidesPlayer(st: Station, px: number, py: number): boolean {
  const front = BOARDS.has(st.id) ? boardZ(st) : st.by + st.h - 0.1;
  return px > st.bx - 0.4 && px < st.bx + st.w + 0.4 && py < front && py > silhouetteTop(st) + FADE_COVER;
}

/** A small roof (tiles): a station's name may run as wide as this (or its station, if wider) plus LABEL_SPILL. */
export const SMALL_ROOF = 3;
/** Tiles a name may spill past its roof (half a tile each side) before it is shrunk. */
const LABEL_SPILL = 1;
/** Station names are never drawn smaller than this (px): a name that would need less is hidden. */
export const LABEL_MIN_PX = 9;

/**
 * The font size (px) of a station's name in the 3D view, or 0 to hide it. Names grow slower than the world when
 * zooming (10 + 2 x zoom px against 16 x zoom px a tile), so at the furthest zoom-out a long name on a small prop ran
 * over its neighbours: one wider than its station (at least a small roof, plus a little spill) shrinks to fit, down
 * to LABEL_MIN_PX, or hides.
 * `textW` is the name's width at `px`.
 */
export function stationLabelPx(px: number, textW: number, tilesW: number, zoom: number): number {
  const room = (Math.max(tilesW, SMALL_ROOF) + LABEL_SPILL) * TS * zoom;
  if (textW <= room) return px;
  const fit = Math.floor((px * room) / textW);
  return fit >= LABEL_MIN_PX ? fit : 0;
}

/** A drawn town's service names are never drawn smaller than this (px), and never hidden. */
export const SERVICE_MIN_PX = 11;
export interface ServiceLabel {
  px: number;
  lines: string[];
}

/**
 * A service's name in a drawn town, in both views (docs/design/town/ui.md §3): today's size if it fits
 * (stationLabelPx's room); else shrunk, down to SERVICE_MIN_PX; else at that size on two lines, broken at the space.
 * `widthAt` gives the name's width at a size.
 */
export function serviceLabel(name: string, widthAt: (px: number) => number, tilesW: number, zoom: number): ServiceLabel {
  const today = Math.round(10 + zoom * 2);
  const room = (Math.max(tilesW, SMALL_ROOF) + LABEL_SPILL) * TS * zoom;
  const w = widthAt(today);
  if (w <= room) return { px: today, lines: [name] };
  if (widthAt(SERVICE_MIN_PX) <= room) return { px: Math.max(SERVICE_MIN_PX, Math.floor((today * room) / w)), lines: [name] };
  const cut = name.indexOf(' ');
  return { px: SERVICE_MIN_PX, lines: cut < 0 ? [name] : [name.slice(0, cut), name.slice(cut + 1)] };
}

/** Where the label sits up a house's front roof slope (0 the eave, 1 the ridge). */
const LABEL_UP_ROOF = 0.6;

/**
 * Where a station's name label goes in the 3D view: a world point (x, y) and a height `h` (screen tiles) for
 * `worldToScreen(x, y, h)`. A house's name lies on its own front roof slope, inside its own silhouette: floated
 * over the ridge, a small house's name landed on the wall or roof of the bigger house behind it. Anything else keeps
 * its name a little above its top.
 */
export function stationLabelAnchor(st: Station, out: { x: number; y: number; h: number }): { x: number; y: number; h: number } {
  out.x = st.bx + st.w / 2;
  if (BOARDS.has(st.id)) {
    // a board stands upright in its tile (board()): its name rides just over its own top, in its own plane.
    // Anchored mid-footprint and high, the Realm Ledger's (board) name landed on the Forge's wall behind it.
    out.y = boardZ(st);
    out.h = stationTop(st) + 0.12;
    return out;
  }
  if (notHouse(st)) {
    out.y = st.by + st.h / 2;
    out.h = stationTop(st) + 0.35;
    return out;
  }
  // the roof as house() builds it: eave over the front wall's overhang (z1 + 0.18), ridge mid-depth
  const { wall, rise } = houseDims(st);
  const z1 = st.by + st.h + 0.18;
  const zm = (st.by + 0.2 + st.by + st.h) / 2;
  out.y = z1 + (zm - z1) * LABEL_UP_ROOF;
  out.h = wall + rise * LABEL_UP_ROOF;
  return out;
}

/** The trade's brass plate on a house's front slope (dressRoof): its middle, as stationLabelAnchor gives a name's. */
export function markAnchor(st: Station, out: { x: number; y: number; h: number }): { x: number; y: number; h: number } {
  const { wall, rise } = houseDims(st);
  const run = (st.h - 0.2) / 2 + 0.18;
  const k = Math.min(0.23, 0.5 / Math.hypot(rise * VS, run));
  out.x = st.bx + st.w / 2;
  out.y = st.by + st.h + 0.18 - run * k;
  out.h = wall + rise * k;
  return out;
}

/** Where a house's front wall tops out (guild banners hang there). Null for non-houses. */
export function wallTop(st: Station): number | null {
  if (notHouse(st)) return null;
  return houseDims(st).wall;
}

/**
 * Paint what lies flat on the ground under a station in the 3D view. Returns false when the 2D art itself should be
 * painted flat (tilled soil).
 */
export function groundUnder(ctx: CanvasRenderingContext2D, st: Station, ox: number, oy: number): boolean {
  const W = st.w * TS;
  const H = st.h * TS;
  if (FLAT.has(st.id)) return false;
  if (st.id === 'runestone') {
    ctx.fillStyle = '#5a5866';
    ctx.fillRect(ox + 2, oy + 6, W - 4, H - 4);
    ctx.fillStyle = '#6e6c7c';
    ctx.fillRect(ox + 4, oy + 8, W - 8, H - 8);
    ctx.fillStyle = '#a98cff';
    ctx.fillRect(ox + W / 2 - 3, oy + H / 2 + 1, 6, 6);
    ctx.fillStyle = '#e8dcff';
    ctx.fillRect(ox + W / 2 - 1, oy + H / 2 + 3, 2, 2);
    return true;
  }
  if (st.id === WELL) {
    // flagstones round the spring, wet and dark at the ring's foot
    ctx.fillStyle = 'rgba(90,86,80,0.7)';
    ctx.fillRect(ox - 2, oy - 2, W + 4, H + 4);
    ctx.fillStyle = 'rgba(60,58,56,0.6)';
    for (let y = -2; y < H + 2; y += 5) ctx.fillRect(ox - 2, oy + y, W + 4, 1);
    for (let y = -2, k = 0; y < H + 2; y += 5, k++) for (let x = (k % 2) * 4; x < W + 4; x += 8) ctx.fillRect(ox - 2 + x, oy + y, 1, 5);
    return true;
  }
  // trodden earth around the footprint
  ctx.fillStyle = 'rgba(70,52,34,0.35)';
  ctx.fillRect(ox - 3, oy + 2, W + 6, H + 3);
  return true;
}

function upscale(src: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, k = 4): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w * k);
  c.height = Math.max(1, h * k);
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.drawImage(src, sx, sy, w, h, 0, 0, w * k, h * k);
  return c;
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function shadeHex(hex: string, amt: number): THREE.Color {
  const c = new THREE.Color(hex);
  return amt < 0 ? c.multiplyScalar(1 + amt) : c.lerp(new THREE.Color(1, 1, 1), amt);
}

/** The shingle shade of row `y` of the roof pattern (times the roof colour). */
export const shingleShade = (y: number) => (y % 4 === 0 ? 0.72 : 0.95 + (y % 4) * 0.03);
/** The brightest shingle row: the shared pattern stores shades over this, the roof's vertex colour brings it back. */
export const SHINGLE_TOP = shingleShade(3);
/** The colour (linear) every vertex of a roof carries: its roof colour, times the pattern's brightest shade. */
export const roofTint = (roof: string) => new THREE.Color(roof).multiplyScalar(SHINGLE_TOP);

let roofTex: THREE.CanvasTexture | null = null;
/**
 * The shingle pattern every roof wears, in grey: a roof's colour comes from its vertex colours (roofTint), so all the
 * roofs share one texture and the merged town draws them in one call. Texel × tint = the roof colour × the shade.
 */
function roofPattern(): THREE.CanvasTexture {
  if (roofTex) return roofTex;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const x = c.getContext('2d')!;
  const grey = (k: number) => '#' + new THREE.Color(1, 1, 1).multiplyScalar(k / SHINGLE_TOP).getHexString();
  // courses of 4 texel rows (one texel = one pixel of the game's 16-per-tile grid), shingles 4 wide, staggered by
  // half a shingle course to course; each shingle a touch lighter or darker than its neighbours (weathering)
  const VARY = [1, 0.94, 0.98, 0.91, 0.97, 0.93, 1, 0.95];
  for (let y = 0; y < 16; y++) {
    const course = y >> 2;
    const off = (course % 2) * 2;
    for (let px = 0; px < 16; px++) {
      const cell = (((px + 16 - off) % 16) >> 2) * 3 + course * 5;
      const seam = y % 4 === 0 || (px + 16 - off) % 4 === 3;
      x.fillStyle = grey(seam ? 0.72 : shingleShade(y) * VARY[cell % VARY.length]);
      x.fillRect(px, y, 1, 1);
    }
  }
  roofTex = tex(c);
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  roofTex.magFilter = THREE.NearestFilter;
  return roofTex;
}

/**
 * Collects solid-colored pieces of one building into a single geometry (vertex colors), so a house is a few draw
 * calls instead of one per plank. Pieces are baked at their position; `twoSided` adds the reversed faces.
 */
export class Parts {
  private list: THREE.BufferGeometry[] = [];
  private c = new THREE.Color();

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation | null, x = 0, y = 0, z = 0, twoSided = false) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.translate(x, y, z);
    if (color !== null) {
      this.c.set(color);
      const n = g.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([this.c.r, this.c.g, this.c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    this.list.push(g);
    if (twoSided) {
      const pos = g.getAttribute('position').array as Float32Array;
      const r = new Float32Array(pos.length);
      // swap the 2nd and 3rd vertex of every triangle: the same faces, seen from the other side
      for (let t = 0; t < pos.length; t += 9) {
        r.set(pos.subarray(t, t + 3), t);
        r.set(pos.subarray(t + 6, t + 9), t + 3);
        r.set(pos.subarray(t + 3, t + 6), t + 6);
      }
      const back = new THREE.BufferGeometry();
      back.setAttribute('position', new THREE.BufferAttribute(r, 3));
      back.computeVertexNormals();
      const colA = g.getAttribute('color');
      if (colA) back.setAttribute('color', colA.clone());
      this.list.push(back);
    }
    if (g !== geo) geo.dispose();
  }

  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x: number, y: number, z: number) {
    this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z);
  }

  /** One mesh for everything added (null when empty). */
  mesh(mat: THREE.Material): THREE.Mesh | null {
    if (!this.list.length) return null;
    const geo = mergeGeometries(this.list);
    for (const g of this.list) g.dispose();
    this.list = [];
    return geo ? new THREE.Mesh(geo, mat) : null;
  }
}

// All relief belongs to the solid batch. Work in the roof's local plane with
// its origin on the front eave. One short run per cut, not a mesh per pixel.
function dressRoof(solid: Parts, mark: readonly number[], cx: number, width: number, y: number,
  z: number, rise: number, run: number) {
  const pitch = -Math.atan2(run, rise);
  const length = Math.hypot(run, rise);
  const trim = (x: number, up: number, w: number, h: number, d: number, color: string) => {
    const geom = new THREE.BoxGeometry(w, h, d).translate(x, up, 0.015).rotateX(pitch);
    solid.add(geom, color, cx, y, z);
  };
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 0.045);
    trim(x, length / 2, 0.11, length, 0.10, '#69412d');
    for (const up of [0.06, length - 0.06]) trim(x, up, 0.16, 0.15, 0.14, '#d59b51');
    solid.box(0.14, 0.15, 0.14, '#754529', cx + x, y + rise + 0.095, z - run);
  }
  trim(0, 0.04, width - 0.25, 0.048, 0.06, '#bf8749');
  const pixel = 1 / TS;
  const plate = Math.min(length * 0.23, 0.5);
  trim(0, plate, 12 * pixel, 12 * pixel, 0.12, '#3a231d');
  let depth = 0.08;
  paintMark(mark, (x, row, w, h, color) => {
    const cut = new THREE.PlaneGeometry(w * pixel, h * pixel);
    cut.translate((x + w / 2 - 5.5) * pixel, plate + (5.5 - row - h / 2) * pixel, depth).rotateX(pitch);
    solid.add(cut, color, cx, y, z);
    depth += 0.0007;
  });
}

function house(st: Station, L: Look, facade: HTMLCanvasElement): THREE.Group {
  const g = new THREE.Group();
  const W = st.w;
  const D = st.h;
  const mark = townMark(st);
  const dims = houseDims(st);
  const Hw = dims.wall * VS;
  const R = dims.rise * VS;
  const x0 = st.bx;
  const x1 = st.bx + W;
  const z0 = st.by + 0.2;
  const z1 = st.by + D;
  const cx = (x0 + x1) / 2;
  const zm = (z0 + z1) / 2;
  const solid = new Parts();
  // body
  solid.box(W - 0.02, Hw, z1 - z0 - 0.02, shadeHex(L.wall, -0.08), cx, Hw / 2, zm);
  // facade: the 2D wall band (door, windows, awning...) on the front wall
  const Hpx = D * TS;
  const roofH = Math.floor(Hpx * 0.55);
  const top = FACADE_PAD_TOP + roofH - 2;
  const crop = upscale(facade, FACADE_PAD_X, top, W * TS, Hpx - roofH + 2);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W, Hw), frontMaterial(tex(crop)));
  front.position.set(cx, Hw / 2, z1 + 0.003);
  // its texture moves into the town's facade atlas (atlasFronts)
  front.userData.facade = true;
  g.add(front);
  // a stone plinth along the base
  solid.box(W + 0.06, 0.12, z1 - z0 + 0.06, shadeHex(L.wall, -0.4), cx, 0.06, zm);
  // gabled roof, ridge along x
  const o = 0.18;
  const eave = Hw - 0.04;
  const ridge = Hw + R;
  const slope = Math.hypot(R + 0.04, zm - z0 + o);
  const pos: number[] = [];
  const uv: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], len: number) => {
    const u = W + 2 * o;
    // one texel per pixel of the game's grid (16 a tile), like the sprites and facades
    const v = len;
    const pts = [a, b, c, a, c, d];
    const uvs = [
      [0, 0],
      [u, 0],
      [u, v],
      [0, 0],
      [u, v],
      [0, v],
    ];
    pts.forEach((p, i) => (pos.push(p[0], p[1], p[2]), uv.push(uvs[i][0], uvs[i][1])));
  };
  quad([x0 - o, eave, z1 + o], [x1 + o, eave, z1 + o], [x1 + o, ridge, zm], [x0 - o, ridge, zm], slope);
  quad([x1 + o, eave, z0 - o], [x0 - o, eave, z0 - o], [x0 - o, ridge, zm], [x1 + o, ridge, zm], slope);
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // the roof's colour, on every vertex (the shingle texture is grey, shared by all roofs)
  const tint = roofTint(L.roof);
  const col = new Float32Array(pos.length);
  for (let i = 0; i < col.length; i += 3) {
    const top = pos[i + 1] === ridge;
    const light = !mark ? 1 : top ? 1.3 : 0.64;
    col.set([tint.r * light, tint.g * light, tint.b * light], i);
  }
  rg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  rg.computeVertexNormals();
  const roof = new THREE.Mesh(rg, roofMaterial(roofPattern()));
  g.add(roof);
  // gable ends
  const gab = new THREE.BufferGeometry();
  gab.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([x0 + 0.01, Hw, z0, x0 + 0.01, Hw, z1, x0 + 0.01, ridge - 0.02, zm, x1 - 0.01, Hw, z1, x1 - 0.01, Hw, z0, x1 - 0.01, ridge - 0.02, zm], 3),
  );
  solid.add(gab, shadeHex(L.wall, -0.15), 0, 0, 0, true);
  // ridge cap and eave trim
  solid.box(W + 2 * o + 0.04, 0.07, 0.12, shadeHex(L.roof, -0.45), cx, ridge + 0.02, zm);
  solid.box(W + 2 * o, 0.05, 0.06, shadeHex(L.roof, -0.45), cx, eave - 0.01, z1 + o);
  // details by station
  if (mark) dressRoof(solid, mark, cx, W + 2 * o, eave, z1 + o, ridge - eave, z1 + o - zm);
  const ch = chimneyOf(st);
  if (mark && ch) {
    solid.box(0.42, 0.105, 0.42, '#997457', ch.x, ch.top - 0.06, ch.z);
    solid.box(0.21, 0.028, 0.21, '#2c2325', ch.x, ch.top, ch.z);
  }
  if (ch) solid.box(0.32, R * 0.7 + ch.h, 0.32, ch.color, ch.x, Hw + R * 0.35 + ch.h / 2 + 0.05, ch.z);
  if (st.id === 'alembic') solid.add(new THREE.CylinderGeometry(0.16, 0.22, 0.45, 10), '#b8703a', x1 - 0.7, ridge + 0.1, zm + 0.1);
  if (st.id === 'lodge') lodgeAntlers(solid, cx, ridge, zm, L.trim);
  if (st.id === 'tannery') {
    // a louvred vent along the ridge: the drying loft breathes through it
    solid.box(1.3, 0.16, 0.34, shadeHex(L.roof, -0.5), x0 + 1.4, ridge + 0.08, zm);
    for (let k = 0; k < 4; k++) solid.box(0.12, 0.1, 0.38, shadeHex(L.wall, 0.1), x0 + 0.92 + k * 0.32, ridge + 0.17, zm);
  }
  const merged = solid.mesh(solidMaterial());
  if (merged) g.add(merged);
  g.traverse((o3) => {
    o3.castShadow = true;
    o3.receiveShadow = true;
  });
  // the body's front face, just behind it, casts the very same shadow
  front.castShadow = false;
  // lit windows: an additive pane over each window and a soft halo around it, dark (invisible) by day; World3D
  // drives their opacity with the night (materials tagged `glow`, kept out of the occluder fade)
  const wallTopPx = roofH - 2;
  const wallPx = Hpx - roofH + 2;
  const { pane, halo } = glowMaterials();
  pane.userData.glow = 1;
  halo.userData.glow = 1;
  pane.visible = halo.visible = false;
  // every pane of the house in one mesh, every halo in another
  const panes: THREE.BufferGeometry[] = [];
  const halos: THREE.BufferGeometry[] = [];
  for (const w of houseWindows(st)) {
    const ww = w.w / TS;
    const wh = ((w.h / wallPx) * Hw);
    const x = x0 + (w.x + w.w / 2) / TS;
    const y = Hw - ((w.y + w.h / 2 - wallTopPx) / wallPx) * Hw;
    if (mark) {
      for (const dx of [-2, 2]) {
        const px = x + dx / TS;
        if (w.h === 5) {
          for (const dy of [-1.5, 1.5])
            panes.push(new THREE.PlaneGeometry(2 / TS, 2 * Hw / wallPx).translate(px, y + dy * Hw / wallPx, z1 + 0.006));
        } else panes.push(new THREE.PlaneGeometry(2 / TS, wh).translate(px, y, z1 + 0.006));
      }
    } else panes.push(new THREE.PlaneGeometry(ww, wh).translate(x, y, z1 + 0.006));
    halos.push(new THREE.PlaneGeometry(ww * 3.2, wh * 3.6).translate(x, y, z1 + 0.012));
  }
  if (mark) {
    // A line of light under the door and a pool on the paving. Both share the
    // pane/halo material and follow the building when it fades behind a player.
    panes.push(new THREE.PlaneGeometry(0.51, 0.045).translate(cx, 0.15, z1 + 0.038));
    halos.push(new THREE.PlaneGeometry(1.9, 2.5).rotateX(-Math.PI / 2).translate(cx, 0.025, z1 + 0.2));
  }
  if (panes.length) {
    const p = new THREE.Mesh(mergeGeometries(panes), pane);
    p.renderOrder = 2;
    const h = new THREE.Mesh(mergeGeometries(halos), halo);
    h.renderOrder = 3;
    g.add(p, h);
    for (const geo of [...panes, ...halos]) geo.dispose();
  }
  return g;
}

/** A stag's skull and antlers mounted on the Trophy Lodge's ridge, facing the street. */
function lodgeAntlers(solid: Parts, cx: number, ridge: number, zm: number, bone: string) {
  const z = zm + 0.06;
  solid.box(0.2, 0.15, 0.24, bone, cx, ridge + 0.1, z);
  solid.box(0.1, 0.08, 0.14, bone, cx, ridge + 0.05, z + 0.16);
  for (const side of [-1, 1]) {
    // a beam sweeping out and up, a tine off it, and the tip
    solid.add(new THREE.BoxGeometry(0.05, 0.36, 0.05).rotateZ(-side * 0.75), bone, cx + side * 0.2, ridge + 0.27, z);
    solid.add(new THREE.BoxGeometry(0.04, 0.2, 0.04).rotateZ(side * 0.2), bone, cx + side * 0.25, ridge + 0.44, z);
    solid.add(new THREE.BoxGeometry(0.04, 0.24, 0.04).rotateZ(-side * 0.35), bone, cx + side * 0.4, ridge + 0.47, z);
  }
}

// A house's materials (shaderwarm.ts compiles their shaders ahead with these same makers).
export const frontMaterial = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map });
export const roofMaterial = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide });
export const solidMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true });
export const glowMaterials = () => ({
  pane: new THREE.MeshBasicMaterial({ color: '#e0902e', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  halo: new THREE.MeshBasicMaterial({ color: '#ff9a3c', map: haloTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
});

let haloTex: THREE.CanvasTexture | null = null;
/** A soft round falloff (white; the material tints it). */
function haloTexture(): THREE.CanvasTexture {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

function board(st: Station, facade: HTMLCanvasElement): THREE.Object3D {
  const geo = voxelGeometry(facade, { maxHalf: 1, flat: true });
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.position.set(st.bx + st.w / 2, 0, boardZ(st));
  m.scale.set(1, VS, 1);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function runestone(st: Station): THREE.Group {
  const g = new THREE.Group();
  const W = st.w * TS;
  const H = st.h * TS;
  const stones: [number, number][] = [[3, -4], [W / 2 - 3, -8], [W - 9, -4], [1, H - 12], [W - 7, H - 12]];
  const rock = new Parts();
  const runes = new Parts();
  for (const [sx, sy] of stones) {
    const h = (14 / TS) * VS;
    const x = st.bx + (sx + 3) / TS;
    const z = st.by + (sy + 14) / TS - 0.12;
    rock.box(6 / TS, h, 4 / TS, '#8a889a', x, h / 2, z);
    runes.add(new THREE.PlaneGeometry(2 / TS, (5 / TS) * VS), null, x, h * 0.6, z + 2 / TS + 0.003);
  }
  const s = rock.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }));
  if (s) {
    s.castShadow = s.receiveShadow = true;
    g.add(s);
  }
  const r = runes.mesh(new THREE.MeshBasicMaterial({ color: '#c9a8ff' }));
  if (r) g.add(r);
  return g;
}

/**
 * Scorchwell's Steaming Well: a square ring of dressed stone with a coping, hot blue-green water inside, and over it a
 * timber frame (two posts, a beam, a plank roof) with a rope and a bucket. Its steam is the smoke of chimneyOf.
 */
function steamingWell(st: Station, look: Look): THREE.Group {
  const g = new THREE.Group();
  const cx = st.bx + st.w / 2;
  const cz = st.by + st.h / 2;
  const R = WELL_RING * VS;
  const stone = new Parts();
  const half = Math.min(st.w, st.h) / 2 - 0.12;
  const t = 0.26;
  // the ring: four walls, then a paler coping on top
  for (const [dx, dz, w, d] of [[0, -half + t / 2, half * 2, t], [0, half - t / 2, half * 2, t], [-half + t / 2, 0, t, half * 2 - t * 2], [half - t / 2, 0, t, half * 2 - t * 2]] as const) {
    stone.box(w, R, d, look.wall, cx + dx, R / 2, cz + dz);
    stone.box(w + 0.04, 0.05 * VS, d + 0.04, '#a8a298', cx + dx, R + 0.025 * VS, cz + dz);
  }
  // the frame (timber)
  const post = 1.25 * VS;
  for (const dx of [-half + 0.1, half - 0.1]) stone.box(0.13, post, 0.13, '#3a2a1e', cx + dx, post / 2, cz);
  stone.box(half * 2, 0.09, 0.12, '#4a3626', cx, post - 0.08, cz);
  stone.box(half * 2 + 0.2, 0.06, 0.7, look.roof, cx, post + 0.03, cz);
  // the rope and the bucket hanging over the water
  stone.box(0.025, post * 0.45, 0.025, '#c8a870', cx, post - 0.08 - post * 0.225, cz);
  stone.box(0.16, 0.14, 0.16, '#5a4030', cx, post * 0.5, cz);
  const m = stone.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }));
  if (m) {
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  // the spring itself, faintly lit from below
  const water = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 - t * 2, half * 2 - t * 2), new THREE.MeshBasicMaterial({ color: '#4a9aa8' }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, R * 0.8, cz);
  g.add(water);
  return g;
}

/**
 * Move the house fronts of the built stations into one facade atlas (atlas.ts): each front keeps its own material
 * (a fading house fades alone) but they all wear the same texture, so the merged town draws them in one call.
 * Returns the atlas texture (null when there are fewer than two fronts: nothing to gain).
 */
export function atlasFronts(objs: THREE.Object3D[]): THREE.Texture | null {
  const fronts: THREE.Mesh[] = [];
  for (const o of objs)
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.isMesh && m.userData.facade && (m.material as THREE.MeshLambertMaterial).map?.image) fronts.push(m);
    });
  if (fronts.length < 2) return null;
  const images = fronts.map((f) => (f.material as THREE.MeshLambertMaterial).map!.image as HTMLCanvasElement);
  const p = packAtlas(images.map((c) => ({ w: c.width, h: c.height })));
  const atlas = tex(paintAtlas(images, p));
  fronts.forEach((f, i) => {
    const mat = f.material as THREE.MeshLambertMaterial;
    mat.map!.dispose();
    mat.map = atlas;
    const uv = f.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) {
      const [u, v] = cellUV(p.cells[i], p.width, p.height, uv.getX(k), uv.getY(k));
      uv.setXY(k, u, v);
    }
    uv.needsUpdate = true;
  });
  return atlas;
}

/** The 3D model of a station, or null when it lies flat in the ground texture. */
export function buildStation(st: Station, look: Look, facade: HTMLCanvasElement): THREE.Object3D | null {
  if (FLAT.has(st.id)) return null;
  if (st.id === 'runestone') return runestone(st);
  if (st.id === WELL) return steamingWell(st, look);
  if (BOARDS.has(st.id)) return board(st, facade);
  return house(st, look, facade);
}
