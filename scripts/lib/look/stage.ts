/**
 * The bench's stage, run inside the game's own page (npm run look, docs/LOOKBENCH.md). The game's loop is held; the
 * bench draws the frames it wants, with the clock, the dice, the light, the wind and the camera set by hand, so that
 * two runs of the same code give the same picture. Dev only: nothing in src/ imports it, so no player downloads it.
 */
import type { Pic } from './measure';

/* eslint-disable @typescript-eslint/no-explicit-any */
export const G = (): any => (window as any).__game;
export const R = (): any => (window as any).__renderer;
export const is3d = () => !!R().three;

/** The picture's second every shot starts from. */
const T0 = 1000;
export const LIGHTS = { dawn: 0.02, day: 0.3, dusk: 0.64, night: 0.8, 'first light': 0.97, sunrise: 0, 'low sun': 0.59, sunset: 0.62, 'last light': 0.67 } as const;
export type Light = keyof typeof LIGHTS;
/** The edges of the day in their order, between a noon and a night to hold them to. */
export const HOURS = ['night', 'first light', 'sunrise', 'dawn', 'day', 'low sun', 'sunset', 'dusk', 'last light'] as const satisfies readonly Light[];

/** The dice again from the start (the page's Math.random is seeded, lookbench.mjs). */
const reseed = () => (window as any).__lookSeed(7);
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

const noop = () => {};
/** What stands in a land beside its ground. While the stage is on, a frame is drawn with the stage's own lists in their place. */
const LISTS = ['nodes', 'warrens', 'camps', 'rings', 'ruins', 'places', 'hidden', 'outposts'];
/** The stage: its own lists and decor, and the game's people and beasts to be put back. */
let on: { lists: Record<string, any[]>; decor: Map<number, any[]>; monsters: any; agents: any } | null = null;

/** Pieces of the classic view's ground that the last frame had only a plain colour for. */
let standIns = 0;

export function setup() {
  const g = G(), r = R();
  g.wallClock = () => Date.now();
  g.invuln = 0;
  r.windOverride = 0.35;
  r.moonOverride = false;
  r.residents.clock = null;
  r.updateGoalMarker = () => null;
  r.goalRing = noop;
  r.waysideSpeech = noop;
  if (r.three) (r.three.fadeOccluders = noop), (r.three.lookThrough = noop), (r.three.adapt = noop);
  else
    r.streamTerrain2d = (...a: number[]) => {
      const tiles = r.realmTiles, tile = Object.getPrototypeOf(tiles).tile;
      standIns = 0;
      tiles.tile = (...b: number[]) => (standIns++, tile.apply(tiles, b));
      Object.getPrototypeOf(r).streamTerrain2d.apply(r, a);
      delete tiles.tile;
    };
  document.querySelectorAll('.modal-back').forEach((m) => m.remove());
}

/** What is not the picture's subject: names, bars, badges. Off for the sheets of figures. */
export function plates(show: boolean) {
  const r = R();
  for (const k of ['nameTag', 'hpBar', 'badge', 'stationNames', 'townNames', 'drawTownNames', 'realmMarks', 'goalPointer', 'placePlate']) {
    if (show) delete r[k];
    else r[k] = noop;
  }
}
export function people(show: boolean) {
  const r = R();
  if (show) (delete r.drawPlayer, delete r.drawResident, delete r.waysiders.drawables);
  else (r.drawPlayer = noop), (r.drawResident = noop), (r.waysiders.drawables = noop);
}

/** An empty stage: the real ground, and nothing on it but what the scene puts there. */
export function stageOn() {
  const g = G(), r = R(), w = g.world, t = r.three;
  if (on) return;
  r.binDecor();
  on = { lists: {}, decor: new Map(), monsters: g.monsters, agents: g.s.agents };
  r.binDecor = noop;
  r.residents.update = noop;
  // (classic 2D: nobody's feet to look for behind a house)
  r.footing = () => void (r.feetN = 0);
  r.seeA.clear();
  // (swapped for the length of a frame only: the world goes on keeping its own lists as the camera moves)
  r.render = (dt: number) => {
    const had = LISTS.map((k) => Object.getOwnPropertyDescriptor(w, k)), bins = r.decorBins;
    for (const k of LISTS) Object.defineProperty(w, k, { value: (on!.lists[k] ??= []), configurable: true, writable: true });
    r.decorBins = on!.decor;
    try {
      Object.getPrototypeOf(r).render.call(r, dt);
    } finally {
      LISTS.forEach((k, i) => (had[i] ? Object.defineProperty(w, k, had[i]!) : delete w[k]));
      r.decorBins = bins;
    }
  };
  // the same light in the middle and in the corners: no vignette, nobody's lantern
  const ctx = r.ctx, make = CanvasRenderingContext2D.prototype.createRadialGradient;
  ctx.createRadialGradient = (...a: Parameters<typeof make>) => {
    const grd = make.apply(ctx, a);
    if (a[0] === r.canvas.width / 2 && a[5] > r.canvas.height / 2) grd.addColorStop = noop;
    return grd;
  };
  if (t) Object.defineProperty(t.torch, 'intensity', { get: () => 0, set: noop, configurable: true });
  bare();
  people(false);
  plates(false);
}
export function bare() {
  const g = G(), r = R();
  if (on) (on.lists = {}), (on.decor = new Map());
  g.monsters = [];
  g.s.agents = [];
  g.loot = [];
  for (const f of r.residents.list) f.out = false;
}
export function stageOff() {
  const g = G(), r = R();
  if (!on) return;
  for (const k of ['render', 'binDecor', 'footing']) delete r[k];
  delete r.residents.update;
  delete r.ctx.createRadialGradient;
  if (r.three) Object.defineProperty(r.three.torch, 'intensity', { value: 0, writable: true, configurable: true });
  r.decorBins = new Map();
  g.monsters = on.monsters;
  g.s.agents = on.agents;
  on = null;
  people(true);
  plates(true);
}
/** Puts something in one of the stage's lists. */
export const put = (list: 'nodes' | 'places', o: Record<string, unknown>) => void (on!.lists[list] ??= []).push(o);
/** With the stage off: these nodes stand among the land's own from now on (none: only its own again). */
export function among(nodes: Record<string, unknown>[]) {
  const r = R(), w = G().world;
  delete r.render;
  if (!nodes.length) return;
  const render = r.render;
  r.render = (dt: number) => {
    const had = Object.getOwnPropertyDescriptor(w, 'nodes'), all = [...w.nodes, ...nodes];
    Object.defineProperty(w, 'nodes', { value: all, configurable: true, writable: true });
    try {
      render.call(r, dt);
    } finally {
      if (had) Object.defineProperty(w, 'nodes', had);
      else delete w.nodes;
    }
  };
}
export function putDecor(kind: string, x: number, y: number, v = 0) {
  const bins = on!.decor, k = Math.floor(y / 16) * 1000 + Math.floor(x / 16);
  if (!bins.has(k)) bins.set(k, []);
  bins.get(k)!.push({ x, y, kind, v, draw: noop });
}

/** Points the camera, wakes the land there and draws until all of it stands. */
export async function lookAt(x: number, y: number, zoom: number) {
  const g = G(), r = R();
  g.p.x = r.camX = x;
  g.p.y = r.camY = y;
  g.path = [];
  g.action = null;
  r.zoom = zoom;
  g.world.follow?.(x, y, Infinity);
  r.snowK = r.wildK = -1; // (what eases as one walks starts from where one is: a picture must not depend on the one before)
  let calm = 0;
  for (let i = 0; i < 400 && calm < 3; i++) {
    rewind();
    r.render(1 / 60);
    const t = r.three;
    const busy = t ? !!t.standIn?.mesh.visible || (t.cur?.towns && t.kitTown && !t.kitTown.ready) || (t.warm && !t.warm.done && i < 40) || t.frameNo - t.lastBuilt < 2 : standIns > 0;
    calm = busy ? 0 : calm + 1;
    await pause();
  }
}

/** The clock of the picture back to its start: what follows is the same on every run. */
export function rewind(at = T0) {
  const r = R(), t = r.three;
  reseed();
  r.t = at;
  r.flap = 0;
  r.shake = 0;
  if (t) {
    t.time = at;
    t.cloudOff = 0;
    t.ripples?.clear();
    t.debris.ps.length = t.sparks.ps.length = 0;
  }
}

export function light(l: Light, season = 0) {
  const g = G(), r = R();
  r.dayOverride = LIGHTS[l];
  const LEN = 3 * 86400;
  // (the realm's clock in the middle of the season asked for, by its place in data/seasons.ts: 2 has the rain, 3 the snow)
  const now = LEN * (4 + season) + LEN / 2;
  g.s.time = now;
}
/** Lets rain, snow and frost come all the way in (they fade over seconds). */
export async function weatherIn() {
  for (let i = 0; i < 90; i++) R().render(0.1);
  await pause();
}

const shotCanvas = document.createElement('canvas');
/** Draws `n` frames of a thirtieth of a second (`step` before each), then a last one that stands still. */
export function run(n: number, step?: (i: number, dt: number) => void) {
  const r = R(), dt = 1 / 30;
  for (let i = 0; i < n; i++) (step?.(i, dt), r.render(dt));
}
/** The picture as the player has it: the 3D canvas with the 2D one over it. */
export function grab(): HTMLCanvasElement {
  const r = R(), w = r.canvas.width, h = r.canvas.height;
  r.render(0);
  shotCanvas.width = w;
  shotCanvas.height = h;
  const c = shotCanvas.getContext('2d', { willReadFrequently: true })!;
  if (r.three) c.drawImage(r.three.canvas, 0, 0, w, h);
  c.drawImage(r.canvas, 0, 0);
  return shotCanvas;
}
export function cut(from: HTMLCanvasElement, x: number, y: number, w: number, h: number): ImageData {
  return from.getContext('2d', { willReadFrequently: true })!.getImageData(Math.round(x), Math.round(y), w, h);
}
/** Nothing thrown on the ground, neither shade nor light: for telling a figure from what it does to its surroundings. */
export function thrown(show: boolean) {
  const r = R(), t = r.three;
  for (const [o, keys] of [[r, ['shadow', 'groundShade', 'flushGlows']], [t, ['lamp', 'lightPool', 'beam']]] as const) for (const k of o ? keys : []) if (show) delete o[k];
  else o[k] = noop;
  if (t) t.sun.shadow.intensity = show ? 1 : 0;
}

// ------------------------------------------------------------- sheets

export interface Cell {
  id: string;
  label: string;
  pic: Pic;
  /** Figures of it, by name. */
  read?: Record<string, number>;
}
export interface SheetOut {
  /** Its file's name; `base`: the same for every page of one sheet. */
  name: string;
  base: string;
  png: string;
  cells: { id: string; x: number; y: number; w: number; h: number; read: Record<string, number> }[];
}
const PAD = 4, CAP = 13;
/** A page is no taller than this: a taller picture is shrunk by whoever looks at it. */
const TALL = 1500;
export function sheet(base: string, title: string, cells: readonly Cell[], across: number, scale = 1): SheetOut[] {
  const pages: Cell[][][] = [[]];
  let high = 0;
  for (let i = 0; i < cells.length; i += across) {
    const row = cells.slice(i, i + across), h = Math.max(...row.map((c) => c.pic.h)) * scale + CAP + PAD;
    if (high && high + h > TALL) pages.push([]), (high = 0);
    pages[pages.length - 1].push(row);
    high += h;
  }
  return pages.map((rows, i) => page(base, pages.length > 1 ? `${base}-${i + 1}` : base, pages.length > 1 ? `${title} · ${i + 1} of ${pages.length}` : title, rows, scale));
}
function page(base: string, name: string, title: string, rows: readonly Cell[][], scale: number): SheetOut {
  const out: SheetOut['cells'] = [];
  const px = (v: number) => Math.round(v * scale);
  const W = Math.max(360, ...rows.map((r) => r.reduce((s, c) => s + px(c.pic.w) + PAD, PAD)));
  const H = 20 + rows.reduce((s, r) => s + Math.max(...r.map((c) => px(c.pic.h))) + CAP + PAD, 0);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  x.fillStyle = '#17151c';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffd98a';
  x.font = 'bold 12px sans-serif';
  x.fillText(title, PAD, 14);
  x.font = '10px sans-serif';
  x.imageSmoothingEnabled = scale < 1;
  let py = 20;
  const tmp = document.createElement('canvas');
  for (const row of rows) {
    let qx = PAD;
    const tall = Math.max(...row.map((r) => px(r.pic.h)));
    for (const cell of row) {
      tmp.width = cell.pic.w;
      tmp.height = cell.pic.h;
      tmp.getContext('2d')!.putImageData(cell.pic instanceof ImageData ? cell.pic : new ImageData(new Uint8ClampedArray(cell.pic.data), cell.pic.w), 0, 0);
      const w = px(cell.pic.w), h = px(cell.pic.h);
      x.drawImage(tmp, qx, py, w, h);
      x.save();
      x.beginPath();
      x.rect(qx, py + h, w, CAP);
      x.clip();
      x.fillStyle = '#cfc8bb';
      x.fillText(cell.label, qx + 1, py + h + 10);
      x.restore();
      out.push({ id: cell.id, x: qx, y: py, w, h, read: cell.read ?? {} });
      qx += w + PAD;
    }
    py += tall + CAP + PAD;
  }
  return { name, base, png: c.toDataURL('image/png').split(',')[1], cells: out };
}
/** `ImageData` calls its sides width and height; the measures want `w` and `h`. */
export function pic(d: ImageData): Pic & ImageData {
  return Object.assign(d, { w: d.width, h: d.height });
}
