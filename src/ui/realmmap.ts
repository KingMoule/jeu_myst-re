// Realm 2.0 R1.8 (docs/design/map2.md §6 "World map", §7): the world map of a chunked realm (the `?realm=big` dev
// harness; the server's realm later). Opened by M, the minimap or the phone's map button in place of the solo map.
// - Three zooms (Realm, Land, Local), with wheel, buttons, drag, double-click and a two-finger pinch in between.
// - The base comes from the plan, never a chunk: a coarse field (realmmapdata.ts) painted as parchment, with coasts,
//   land borders, rivers and ridges; the explored mask (realm/explored.ts) lifts the parchment where the character has
//   been, showing the land's own colours (the chunk stream's colour tiles, kept in an atlas as they come).
// - Over it: roads tinted by their band's danger against your level (closed ones dashed), districts' bands in the
//   same tints, crossings, hubs, unwoven lands in their haze with their work's progress, the frontier hatched past the Beacon Line and the
//   line's chain (linked links glow, a cold link is a dotted gap), camps, places and elites seen, you and your goal.
//   Names are placed by priority, never over one another (Labels).
// - Cards: a hub (band, road from you, services, residents' needs, "Set as destination"), a crossing, a land, a beacon.
// Loaded lazily with the realm (main.ts): the solo bundle never carries it; the solo map (ui.ts #bigmap) is untouched.
import './realmmap.css';
import type { Game } from '../game/game';
import { exploredMask, isExplored, EXPLORE_CN, EXPLORE_CHUNK, exploredCount } from '../game/realm/explored';
import type { RealmGameWorld } from '../game/realm/harness';
import type { HubInfo, RealmPlan } from '../game/realm/plan';
import { REGIONAL_COLOR } from '../game/regionals';
import { ELITE_COLOR } from '../data/elites';
import { LANDS } from '../data/lands';
import { PLACES, placeDef } from '../data/places';
import { placeSeen } from '../game/places';
import { lookTileColor, COARSE_KIND, LOOK_NAMES, type RealmTiles } from '../render/realmlooks';
import {
  buildField,
  bandText,
  borderSteps,
  chainLinks,
  crossingText,
  DANGER,
  dangerFor,
  detailAt,
  hubCard,
  lineFront,
  nearestStop,
  regionAnchors,
  roadMinutes,
  unwovenLands,
  W_LAKE,
  W_SEA,
  ZOOM_NAMES,
  zoomScales,
  type MapField,
  type UnwovenLand,
} from './realmmapdata';
import { unstirred } from '../game/wild/cairn';
import { signs } from './kit/signs';

const SIZE = EXPLORE_CN * EXPLORE_CHUNK;
/** Atlas pixels a tile's side (the explored colours: 4 tiles a pixel, 16 px a chunk). */
const ATLAS = 512;
const ATLAS_K = ATLAS / SIZE;
/** Milliseconds of field building a slice (the map's base comes in a few dozen slices at boot). */
const SLICE_MS = 5;
/** Hub and crossing hit radius in CSS pixels (map2 §6: 44 px targets). */
const HIT = 22;

const INK = '#2b2116';
const HALO = 'rgba(244,234,208,0.9)';
const GOLD = '#ffd34a';
/** Parchment by land family (1 forest, 2 fen, 3 ash, 4 snow). */
const PARCH: Record<number, [number, number, number]> = { 1: [214, 204, 160], 2: [206, 200, 164], 3: [212, 194, 168], 4: [224, 220, 206] };
const PARCH_DEFAULT: [number, number, number] = [216, 202, 166];
const SEA: [number, number, number] = [156, 178, 176];
const LAKE: [number, number, number] = [138, 172, 182];

/** What a click on the map found. */
type Pick =
  | { kind: 'hub'; hub: HubInfo }
  | { kind: 'crossing'; id: string; x: number; y: number; open: boolean }
  | { kind: 'beacon'; id: string }
  | { kind: 'land'; region: number }
  | null;

interface Pointer {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

const hex = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class RealmMap {
  readonly el: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly card: HTMLElement;
  private readonly status: HTMLElement;
  private readonly w: RealmGameWorld;
  private readonly plan: RealmPlan;
  // the base (built once, a slice at a time)
  private field: MapField | null = null;
  private fieldIt: Generator<number> | null = null;
  private fieldDone = 0;
  private parch: HTMLCanvasElement | null = null;
  private colourBase: HTMLCanvasElement | null = null;
  private coast: Path2D | null = null;
  private borders: Path2D | null = null;
  private districtLines: Path2D | null = null;
  private rivers: { path: Path2D; w: number }[] = [];
  private anchors: ({ x: number; y: number; depth: number } | null)[] = [];
  private regionMask: HTMLCanvasElement[] = [];
  // the explored colours and the fog
  private readonly atlas: HTMLCanvasElement;
  private readonly atlasHas = new Uint8Array(EXPLORE_CN * EXPLORE_CN);
  private fog: HTMLCanvasElement | null = null;
  private fogKey = '';
  private tilesRev = -1;
  // layers rebuilt as the realm or the level changes
  private hazeMask: HTMLCanvasElement | null = null;
  private lineMask: HTMLCanvasElement | null = null;
  private stateKey = '';
  private hatchHaze: HTMLCanvasElement | null = null;
  private hatchLine: HTMLCanvasElement | null = null;
  private grain: HTMLCanvasElement | null = null;
  private scratch: HTMLCanvasElement | null = null;
  // things seen this session (positions: the save keeps their ids, the chunks their places)
  private readonly seenPlaces = new Map<string, { x: number; y: number; name: string; spent: boolean }>();
  private readonly seenElites = new Map<string, { x: number; y: number; name: string }>();
  // the view: the tile at the canvas's middle and the scale (CSS px a tile)
  private cx = 0;
  private cy = 0;
  private scale = 0.3;
  private anim: { x0: number; y0: number; s0: number; x1: number; y1: number; s1: number; t: number } | null = null;
  private readonly pointers = new Map<number, Pointer>();
  private dragged = false;
  private pinch: { d: number; s: number; mx: number; my: number } | null = null;
  private lastTap = 0;
  private dirty = true;
  private opened = false;
  /** The card's words last written, and a line said after its button was pressed. */
  private cardHtml = '';
  private notice: { hub: string; text: string } | null = null;
  private frame = 0;
  private raf = 0;
  private sel: Pick = null;
  private route: { key: string; pts: (readonly [number, number])[] } | null = null;
  private progress: ((work: string) => number) | undefined;
  private W = 1;
  private H = 1;
  private dpr = 1;

  constructor(
    private readonly g: Game,
    private readonly tiles: RealmTiles | null,
  ) {
    this.w = g.world as RealmGameWorld;
    this.plan = this.w.big.plan;
    this.atlas = document.createElement('canvas');
    this.atlas.width = this.atlas.height = ATLAS;
    const el = document.createElement('div');
    el.id = 'realmmap';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'World map');
    el.innerHTML = `<div class="rm-frame frame">
      <div class="rm-head">
        <span class="title rm-title">The March</span>
        <span class="rm-where"></span>
        <span class="spacer"></span>
        <div class="rm-stops" role="group" aria-label="Zoom">${ZOOM_NAMES.map((n, i) => `<button class="small" data-z="${i}">${n}</button>`).join('')}</div>
        <button class="rm-x" aria-label="Close the map" title="Close (M or Esc)">✕</button>
      </div>
      <div class="rm-body">
        <canvas class="rm-canvas"></canvas>
        <div class="rm-ctrl">
          <button data-zin aria-label="Zoom in" title="Zoom in (+)">+</button>
          <button data-zout aria-label="Zoom out" title="Zoom out (-)">−</button>
          <button data-me aria-label="Centre on you" title="Centre on you">◎</button>
          <button data-key aria-label="Map key" title="Map key">?</button>
        </div>
        <div class="rm-legend">${legendHtml()}</div>
        <div class="rm-status"></div>
        <div class="rm-card frame" hidden></div>
      </div>
    </div>`;
    document.body.appendChild(el);
    this.el = el;
    this.canvas = el.querySelector('.rm-canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.card = el.querySelector('.rm-card')!;
    this.status = el.querySelector('.rm-status')!;
    el.querySelector<HTMLButtonElement>('.rm-x')!.onclick = () => this.close();
    el.addEventListener('click', (e) => {
      if (e.target === el) this.close();
    });
    el.querySelectorAll<HTMLButtonElement>('[data-z]').forEach((b) => (b.onclick = () => this.zoomTo(+b.dataset.z!)));
    el.querySelector<HTMLButtonElement>('[data-zin]')!.onclick = () => this.step(1);
    el.querySelector<HTMLButtonElement>('[data-zout]')!.onclick = () => this.step(-1);
    el.querySelector<HTMLButtonElement>('[data-me]')!.onclick = () => this.centreOnPlayer(true);
    el.querySelector<HTMLButtonElement>('[data-key]')!.onclick = () => el.classList.toggle('rm-keyflip');
    this.bindInput();
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('resize', () => (this.dirty = true));
    // the base starts at once, a slice at a time, so it is ready by the time the map is first opened
    this.fieldIt = this.make();
    const work = () => {
      if (!this.fieldIt) return;
      this.buildSlice();
      if (this.fieldIt) setTimeout(work, 16);
    };
    setTimeout(work, 400);
  }

  /** The realm's works' progress (0..1 by work id), once the realm keeps it (the server); absent: not begun. */
  setWorkProgress(fn: ((work: string) => number) | undefined) {
    this.progress = fn;
    this.stateKey = '';
    this.dirty = true;
  }

  isOpen(): boolean {
    return this.el.classList.contains('open');
  }

  toggle() {
    if (this.isOpen()) this.close();
    else this.open();
  }

  open() {
    this.el.classList.add('open');
    this.measure();
    // the first time, it opens on the land round you; then as you left it
    if (!this.opened) this.scale = this.stops()[1];
    this.opened = true;
    this.centreOnPlayer(false);
    this.dirty = true;
    this.loop();
  }

  /** Close (Esc, M, the ✕): true if it was open. */
  close(): boolean {
    if (!this.isOpen()) return false;
    this.el.classList.remove('open');
    this.select(null);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    return true;
  }

  /** Four times a second from the UI, open or not: take in new colour tiles and things seen; redraw when open. */
  tick() {
    this.remember();
    this.takeTiles();
    if (this.isOpen()) {
      this.dirty = true;
      if (this.sel?.kind === 'hub') this.showCard(this.sel, false);
    }
  }

  // ------------------------------------------------------------------ base

  private buildSlice() {
    const it = this.fieldIt!;
    const t0 = performance.now();
    while (performance.now() - t0 < SLICE_MS) {
      const r = it.next();
      if (r.done) {
        this.fieldIt = null;
        this.dirty = true;
        return;
      }
      this.fieldDone = r.value;
    }
    if (this.isOpen()) this.dirty = true;
  }

  /** The field, then all that is drawn from it, a piece at a time; the map draws once it has the lot. */
  private *make(): Generator<number> {
    const f = yield* buildField(this.plan);
    for (const _ of this.bake(f)) yield 1;
    this.field = f;
  }

  /** Once the field is in: the parchment, the land colours, the coasts, borders and rivers, the names' anchors. */
  private *bake(f: MapField): Generator<void> {
    const n = f.n;
    const regions = this.plan.regions();
    const parch = canvasOf(n);
    const base = canvasOf(n);
    const pi = parch.getContext('2d')!.createImageData(n, n);
    const bi = base.getContext('2d')!.createImageData(n, n);
    for (let j = 0; j < n; j++) {
      if (j % 32 === 0) yield;
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const o = k * 4;
        const e = f.elev[k];
        // a hill shade from the north-west, and a little grain
        const en = f.elev[Math.max(0, j - 1) * n + Math.max(0, i - 1)];
        const shade = Math.max(-0.12, Math.min(0.12, (en - e) * 3.2));
        const grain = ((Math.imul(k, 2654435761) >>> 27) - 16) * 0.004;
        let c: [number, number, number];
        if (f.water[k] === W_SEA) c = SEA;
        else if (f.water[k] === W_LAKE) c = LAKE;
        else {
          const r = regions[f.region[k]];
          const p = (r && PARCH[r.family]) || PARCH_DEFAULT;
          const m = 1 - shade + grain;
          c = [p[0] * m, p[1] * m, p[2] * m];
        }
        pi.data[o] = c[0];
        pi.data[o + 1] = c[1];
        pi.data[o + 2] = c[2];
        pi.data[o + 3] = 255;
        // the land's own colours (explored ground still on its way: the plan's looks)
        if (f.water[k] === W_SEA) {
          // (the sea under the fog is the parchment's: no dark seam where the fog's edge thins)
          bi.data.set([SEA[0], SEA[1], SEA[2], 255], o);
          continue;
        }
        const look = f.look[k];
        const name = look < LOOK_NAMES.length ? LOOK_NAMES[look] : 'sea';
        const rgb = parseInt(lookTileColor(look, COARSE_KIND[name]).slice(1), 16);
        const m2 = 1 - shade * 0.8;
        bi.data[o] = ((rgb >> 16) & 255) * m2;
        bi.data[o + 1] = ((rgb >> 8) & 255) * m2;
        bi.data[o + 2] = (rgb & 255) * m2;
        bi.data[o + 3] = 255;
      }
    }
    yield;
    parch.getContext('2d')!.putImageData(pi, 0, 0);
    base.getContext('2d')!.putImageData(bi, 0, 0);
    this.parch = parch;
    this.colourBase = base;
    yield;
    this.coast = toPath(yield* borderSteps(f, (k) => (f.water[k] === W_SEA ? -1 : 0)));
    yield;
    this.borders = toPath(yield* borderSteps(f, (k) => (f.water[k] === W_SEA ? -1 : f.region[k]), true));
    yield;
    this.districtLines = toPath(yield* borderSteps(f, (k) => (f.region[k] < 0 ? -1 : f.district[k]), true));
    yield;
    this.anchors = regionAnchors(f, regions.length, this.plan.hubs());
    // a mask per region (the haze and the line's hatching are drawn through them)
    this.regionMask = [];
    for (const r of regions) {
      yield;
      const c = canvasOf(n);
      const im = c.getContext('2d')!.createImageData(n, n);
      for (let k = 0; k < n * n; k++) if (f.region[k] === r.index && f.water[k] !== W_SEA) im.data[k * 4 + 3] = 255;
      c.getContext('2d')!.putImageData(im, 0, 0);
      this.regionMask.push(c);
    }
    yield;
    // rivers wider than a brook
    this.rivers = [];
    for (const r of this.plan.rivers()) {
      let wmax = 0;
      for (const v of r.width) wmax = Math.max(wmax, v);
      if (wmax < 1.2 || r.points.length < 2) continue;
      const p = new Path2D();
      r.points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
      this.rivers.push({ path: p, w: wmax });
    }
    this.rivers.sort((a, b) => a.w - b.w);
    yield;
    this.grain = grainCanvas();
    this.hatchHaze = hatchCanvas(10, 'rgba(110,100,88,0.32)', 1);
    this.hatchLine = hatchCanvas(7, 'rgba(150,40,28,0.42)', -1);
  }

  /** The explored colours: each explored chunk's colour tile, kept in the atlas once it comes (16 px a chunk). */
  private takeTiles() {
    const t = this.tiles;
    if (!t || t.rev === this.tilesRev) return;
    this.tilesRev = t.rev;
    const bits = exploredMask(this.g.s);
    const ctx = this.atlas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    const side = EXPLORE_CHUNK * ATLAS_K;
    for (let id = 0; id < EXPLORE_CN * EXPLORE_CN; id++) {
      if (this.atlasHas[id] || !isExplored(bits, id)) continue;
      const c = t.tile(id);
      if (!c || c.width < 64) continue;
      ctx.drawImage(c, (id % EXPLORE_CN) * side, ((id / EXPLORE_CN) | 0) * side, side, side);
      this.atlasHas[id] = 1;
      this.fogKey = '';
    }
  }

  /** Places, camps and elites seen (positions kept for the session; the save keeps which places were found). */
  private remember() {
    const g = this.g;
    for (const site of this.w.places) {
      if (site.realm || !placeSeen(g, site.id)) continue;
      const d = placeDef(site);
      if (d && d.kind !== 'page') this.seenPlaces.set(site.id, { x: site.x, y: site.y, name: d.name, spent: false });
    }
    // on their map from an earlier session, its chunk asleep: about where it stands, until they come by again
    for (const d of [...PLACES, ...LANDS]) {
      if (d.kind === 'page' || this.seenPlaces.has(d.id) || !placeSeen(g, d.id)) continue;
      const at = this.w.placeSpot(d.id);
      if (at) this.seenPlaces.set(d.id, { x: at.x, y: at.y, name: d.name, spent: false });
    }
    for (const m of g.monsters) {
      if (!m.elite || m.dead || !m.def.regional) continue;
      this.seenElites.set(m.def.id, { x: m.x, y: m.y, name: m.def.regional.title });
    }
  }

  /** The fog: the parchment, lifted (softly) where the character has been. Rebuilt as the mask grows. */
  private fogLayer(): HTMLCanvasElement | null {
    if (!this.parch) return null;
    const bits = exploredMask(this.g.s);
    const key = `${exploredCount(bits)}:${this.g.s.realm2?.explored ?? ''}`;
    if (this.fog && key === this.fogKey) return this.fog;
    this.fogKey = key;
    const fog = this.fog ?? canvasOf(ATLAS);
    const ctx = fog.getContext('2d')!;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, ATLAS, ATLAS);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.parch, 0, 0, ATLAS, ATLAS);
    // the mask: a pixel a chunk, upscaled softly
    const m = canvasOf(EXPLORE_CN);
    const mi = m.getContext('2d')!.createImageData(EXPLORE_CN, EXPLORE_CN);
    for (let id = 0; id < EXPLORE_CN * EXPLORE_CN; id++) if (isExplored(bits, id)) mi.data[id * 4 + 3] = 255;
    m.getContext('2d')!.putImageData(mi, 0, 0);
    const big = canvasOf(ATLAS);
    const bc = big.getContext('2d')!;
    bc.imageSmoothingEnabled = false;
    bc.filter = 'blur(5px)';
    bc.drawImage(m, 0, 0, ATLAS, ATLAS);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(big, 0, 0);
    ctx.drawImage(big, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    this.fog = fog;
    return fog;
  }

  /** The masks of the unwoven lands (the haze) and of the land past the Beacon Line (the frontier, less the ground round linked sites). */
  private stateLayers() {
    const f = this.field;
    if (!f) return;
    const regions = this.plan.regions();
    const line = this.plan.line();
    const key = regions.map((r) => (r.woven ? 1 : 0)).join('') + '|' + line.map((b) => (b.linked ? 2 : b.lit ? 1 : 0)).join('');
    if (this.hazeMask && key === this.stateKey) return;
    this.stateKey = key;
    const n = f.n;
    const haze = this.hazeMask ?? canvasOf(n);
    const past = this.lineMask ?? canvasOf(n);
    const hc = haze.getContext('2d')!;
    const pc = past.getContext('2d')!;
    hc.clearRect(0, 0, n, n);
    pc.clearRect(0, 0, n, n);
    for (const r of regions) {
      if (!r.woven) hc.drawImage(this.regionMask[r.index], 0, 0);
      else if (r.role === 'frontier') pc.drawImage(this.regionMask[r.index], 0, 0);
    }
    // a linked site keeps the peace round it for a while: no hatching there
    pc.globalCompositeOperation = 'destination-out';
    for (const b of line)
      if (b.linked) {
        pc.beginPath();
        pc.arc(b.x / f.step, b.y / f.step, 56 / f.step, 0, Math.PI * 2);
        pc.fill();
      }
    pc.globalCompositeOperation = 'source-over';
    this.hazeMask = haze;
    this.lineMask = past;
  }

  // ------------------------------------------------------------------ view

  private measure() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = Math.max(1, r.width);
    this.H = Math.max(1, r.height);
    const pw = Math.round(this.W * this.dpr);
    const ph = Math.round(this.H * this.dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
  }

  private stops(): [number, number, number] {
    return zoomScales(Math.min(this.W, this.H) * 0.94);
  }

  private clampView() {
    const s = this.stops();
    this.scale = Math.max(s[0] * 0.9, Math.min(s[2] * 2.5, this.scale));
    const hw = this.W / 2 / this.scale;
    const hh = this.H / 2 / this.scale;
    // the realm stays on the canvas (centred when it is smaller than it)
    this.cx = hw * 2 >= SIZE ? SIZE / 2 : Math.max(hw, Math.min(SIZE - hw, this.cx));
    this.cy = hh * 2 >= SIZE ? SIZE / 2 : Math.max(hh, Math.min(SIZE - hh, this.cy));
  }

  private toScreen(x: number, y: number): [number, number] {
    return [(x - this.cx) * this.scale + this.W / 2, (y - this.cy) * this.scale + this.H / 2];
  }

  private toTile(sx: number, sy: number): [number, number] {
    return [(sx - this.W / 2) / this.scale + this.cx, (sy - this.H / 2) / this.scale + this.cy];
  }

  private centreOnPlayer(animate: boolean) {
    if (animate) this.animateTo(this.g.p.x, this.g.p.y, Math.max(this.scale, this.stops()[1]));
    else {
      this.cx = this.g.p.x;
      this.cy = this.g.p.y;
      this.clampView();
    }
  }

  private animateTo(x: number, y: number, s: number) {
    this.anim = { x0: this.cx, y0: this.cy, s0: this.scale, x1: x, y1: y, s1: s, t: 0 };
    this.dirty = true;
  }

  /** Zoom to a stop (0 realm, 1 land, 2 local), about the player when they are in view, else the view's middle. */
  zoomTo(stop: number) {
    const s = this.stops()[Math.max(0, Math.min(2, stop))];
    const [px, py] = this.toScreen(this.g.p.x, this.g.p.y);
    const inView = px > 0 && py > 0 && px < this.W && py < this.H;
    this.animateTo(inView && stop > 0 ? this.g.p.x : this.cx, inView && stop > 0 ? this.g.p.y : this.cy, s);
  }

  private step(dir: number) {
    const stops = this.stops();
    const cur = nearestStop(this.scale, stops);
    const target = this.anim ? nearestStop(this.anim.s1, stops) : cur;
    const next = Math.max(0, Math.min(2, target + dir));
    if (next === target && Math.abs(Math.log(this.scale / stops[next])) < 0.05) return;
    this.animateTo(this.cx, this.cy, stops[next]);
  }

  /** Zoom by a factor about a screen point (the wheel, the pinch). */
  private zoomAbout(sx: number, sy: number, k: number) {
    const [tx, ty] = this.toTile(sx, sy);
    this.scale *= k;
    this.clampView();
    const [nx, ny] = this.toTile(sx, sy);
    this.cx += tx - nx;
    this.cy += ty - ny;
    this.clampView();
    this.dirty = true;
  }

  // ------------------------------------------------------------------ input

  private bindInput() {
    const c = this.canvas;
    const local = (e: PointerEvent | WheelEvent | MouseEvent): [number, number] => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.anim = null;
      const [x, y] = local(e);
      this.zoomAbout(x, y, Math.pow(1.0018, -e.deltaY * (e.deltaMode === 1 ? 30 : 1)));
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        // (a pointer the browser no longer tracks)
      }
      const [x, y] = local(e);
      this.pointers.set(e.pointerId, { x, y, sx: x, sy: y });
      this.anim = null;
      if (this.pointers.size === 1) this.dragged = false;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: this.scale, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        this.dragged = true;
      }
    });
    c.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      const [x, y] = local(e);
      if (!p) {
        c.style.cursor = this.pick(x, y, true) ? 'pointer' : 'grab';
        return;
      }
      const dx = x - p.x;
      const dy = y - p.y;
      p.x = x;
      p.y = y;
      if (this.pinch && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        // the pinch's middle carries the map, its spread scales it
        this.cx -= (mx - this.pinch.mx) / this.scale;
        this.cy -= (my - this.pinch.my) / this.scale;
        this.pinch.mx = mx;
        this.pinch.my = my;
        this.zoomAbout(mx, my, (this.pinch.s * (d / this.pinch.d)) / this.scale);
        return;
      }
      if (!this.dragged && Math.hypot(x - p.sx, y - p.sy) < 6) return;
      this.dragged = true;
      c.style.cursor = 'grabbing';
      this.cx -= dx / this.scale;
      this.cy -= dy / this.scale;
      this.clampView();
      this.dirty = true;
    });
    const up = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (!p || this.dragged) {
        if (!this.pointers.size) c.style.cursor = 'grab';
        return;
      }
      const [x, y] = local(e);
      // a double tap or double click zooms in there; a single one picks
      const now = performance.now();
      if (now - this.lastTap < 320) {
        this.lastTap = 0;
        const [tx, ty] = this.toTile(x, y);
        const stops = this.stops();
        const next = Math.min(2, nearestStop(this.scale, stops) + 1);
        this.animateTo(tx, ty, Math.max(this.scale, stops[next]));
        return;
      }
      this.lastTap = now;
      this.select(this.pick(x, y, false));
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', (e) => {
      this.pointers.delete(e.pointerId);
      this.pinch = null;
    });
  }

  private onKey(e: KeyboardEvent) {
    if (!this.isOpen() || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key;
    if (k === '+' || k === '=') this.step(1);
    else if (k === '-' || k === '_') this.step(-1);
    else if (k === '0') this.zoomTo(0);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** What is under a screen point: a hub, a crossing, a beacon site, else the land (`hover`: hubs and crossings only). */
  private pick(sx: number, sy: number, hover: boolean): Pick {
    const detail = detailAt(this.scale, this.stops());
    let best: Pick = null;
    let bd = HIT * HIT;
    for (const h of this.plan.hubs()) {
      const [x, y] = this.toScreen(h.x + 0.5, h.y + 0.5);
      const d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < bd) ((bd = d), (best = { kind: 'hub', hub: h }));
    }
    if (best) return best;
    bd = (HIT * 0.8) ** 2;
    for (const n of this.plan.routes().nodes) {
      if (n.kind !== 'crossing' && n.kind !== 'beacon') continue;
      if (n.kind === 'crossing' && detail === 0 && !REALM_CROSSING_MAJOR.has(n.id)) continue;
      const [x, y] = this.toScreen(n.x + 0.5, n.y + 0.5);
      const d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < bd) ((bd = d), (best = n.kind === 'crossing' ? { kind: 'crossing', id: n.id, x: n.x, y: n.y, open: n.open } : { kind: 'beacon', id: n.id }));
    }
    if (best || hover) return best;
    const [tx, ty] = this.toTile(sx, sy);
    const f = this.field;
    if (!f || tx < 0 || ty < 0 || tx >= SIZE || ty >= SIZE) return null;
    const k = Math.floor(ty / f.step) * f.n + Math.floor(tx / f.step);
    return f.region[k] >= 0 && f.water[k] !== W_SEA ? { kind: 'land', region: f.region[k] } : null;
  }

  // ------------------------------------------------------------------ cards

  private select(p: Pick) {
    this.sel = p;
    this.notice = null;
    this.dirty = true;
    if (!p) {
      this.card.hidden = true;
      this.el.classList.remove('rm-carded');
      return;
    }
    this.showCard(p, true);
  }

  private showCard(p: NonNullable<Pick>, fresh: boolean) {
    const g = this.g;
    const lvl = g.level('combat');
    let html = '';
    if (p.kind === 'hub') {
      const h = p.hub;
      const here = this.plan.safeAt(g.p.x, g.p.y) && this.plan.nearestHub(g.p.x, g.p.y, true)?.id === h.id;
      const road = this.roadTo(h);
      // (R2-live: no caravans on a realm's page, so no rides and nobody asking for an escort)
      const sighted = g.sim.mirrored;
      const c = hubCard(this.plan, h, lvl, road, here, sighted);
      const target = this.w.guide.pin?.hub === h.id;
      const dz = DANGER[c.danger];
      html = `<div class="rm-card-head"><div><div class="rm-card-name">${esc(c.name)}</div><div class="rm-card-sub">${esc(c.kind)}${c.start ? ' · start' : ''}</div></div>
        <button class="rm-card-x" aria-label="Close the card">✕</button></div>
        <div class="rm-chips"><span class="rm-chip" style="--c:${dz.color}"><b>${c.band}</b> ${dz.word}</span>${
          c.here ? '<span class="rm-chip" style="--c:#9fe0ff">You are here</span>' : c.road ? `<span class="rm-chip" style="--c:#e8dcc4">${c.road.minutes} min by road · ${c.road.tiles} tiles</span>` : c.woven ? '' : '<span class="rm-chip" style="--c:#cfc6b0">In the haze</span>'
        }</div>
        ${c.woven ? '' : '<p class="rm-note">This land is not woven in yet: its roads fade into the haze.</p>'}
        <div class="rm-sect">Services</div><div class="rm-tags">${c.services.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
        ${c.needs.length ? `<div class="rm-sect">Residents ask</div><ul class="rm-needs">${c.needs.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <div class="rm-actions">
          <button class="primary" data-dest ${!c.woven || c.here ? 'disabled' : ''}>${target ? 'Clear destination' : 'Set as destination'}</button>
          ${sighted ? '' : '<button data-ride disabled title="Caravan rides are not running in this realm yet">Ride here</button>'}
        </div>
        <div class="rm-foot" aria-live="polite">${esc(this.notice?.hub === h.id ? this.notice.text : target ? 'Your destination: follow the gold arrow.' : c.woven && !c.here && !sighted ? 'Rides are not running yet: walk the roads.' : '')}</div>`;
    } else if (p.kind === 'crossing') {
      const t = crossingText(p.id, p.open, lvl);
      const dz = t.danger === null ? null : DANGER[t.danger];
      html = `<div class="rm-card-head"><div><div class="rm-card-name">${esc(t.name)}</div><div class="rm-card-sub">Crossing</div></div><button class="rm-card-x" aria-label="Close the card">✕</button></div>
        <div class="rm-chips">${p.open ? '<span class="rm-chip" style="--c:#7fc46a">Open</span>' : '<span class="rm-chip" style="--c:#cfc6b0">Closed</span>'}${dz ? `<span class="rm-chip" style="--c:${dz.color}">${dz.word} for you</span>` : ''}</div>
        <ul class="rm-needs">${t.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    } else if (p.kind === 'beacon') {
      const b = this.plan.line().find((x) => x.id === p.id);
      if (!b) return this.select(null);
      const before = b.after ? this.plan.line().find((x) => x.id === b.after)?.name : null;
      const state = b.linked ? 'Lit and linked: the Beacon Line holds here.' : b.lit ? 'Lit, but cut off: the site before it is dark.' : 'Cold. No fire burns here.';
      html = `<div class="rm-card-head"><div><div class="rm-card-name">${esc(cap(b.name))}</div><div class="rm-card-sub">Beacon site · ${esc(this.plan.regionName(b.region))}</div></div><button class="rm-card-x" aria-label="Close the card">✕</button></div>
        <div class="rm-chips"><span class="rm-chip" style="--c:${b.linked ? GOLD : b.lit ? '#ffb060' : '#cfc6b0'}">${b.linked ? 'Linked' : b.lit ? 'Lit' : 'Cold'}</span></div>
        <ul class="rm-needs"><li>${state}</li><li>${b.root ? 'A root of the line: the chain climbs from here.' : `A link of the chain, after ${esc(before ?? 'another site')}.`}</li><li>Past the line: no respawn, no caravan, and the best spoils.</li></ul>`;
    } else {
      const r = this.plan.regions()[p.region];
      const u = r.woven ? null : unwovenLands(this.plan, this.progress).find((x) => x.region === r.index) ?? null;
      const hubs = this.plan.hubs().filter((h) => h.region === r.index);
      const dz = DANGER[dangerFor(r.band, lvl)];
      const role = r.role === 'start' ? 'A starting land' : r.role === 'frontier' ? 'Frontier, past the Beacon Line' : r.role === 'sealed' ? 'Sealed' : 'A land of the middle bands';
      html = `<div class="rm-card-head"><div><div class="rm-card-name">${esc(r.name)}</div><div class="rm-card-sub">${role}</div></div><button class="rm-card-x" aria-label="Close the card">✕</button></div>
        <div class="rm-chips"><span class="rm-chip" style="--c:${dz.color}"><b>${bandText(r.band)}</b> ${dz.word}</span>${u ? `<span class="rm-chip" style="--c:#cfc6b0">${u.turn}</span>` : ''}</div>
        ${u ? workHtml(u) : ''}
        ${hubs.length ? `<div class="rm-sect">Hubs</div><div class="rm-tags">${hubs.map((h) => `<span>${esc(h.name)} · ${bandText(h.band)}</span>`).join('')}</div>` : ''}`;
    }
    // (refreshed four times a second: the DOM is touched only when the words change, so a hover or focus survives)
    if (!fresh && html === this.cardHtml) return;
    this.cardHtml = html;
    this.card.innerHTML = signs(html);
    this.card.hidden = false;
    this.el.classList.add('rm-carded');
    this.card.querySelector<HTMLButtonElement>('.rm-card-x')!.onclick = () => this.select(null);
    const dest = this.card.querySelector<HTMLButtonElement>('[data-dest]');
    if (dest && p.kind === 'hub')
      dest.onclick = () => {
        const on = this.w.guide.pin?.hub === p.hub.id;
        this.w.guide.setTarget(on ? null : p.hub.id);
        this.w.guide.update(g.p.x, g.p.y, g.now);
        this.route = null;
        this.notice = { hub: p.hub.id, text: on ? 'Destination cleared.' : `Destination set: ${p.hub.name}. Follow the gold arrow.` };
        this.showCard(p, false);
        this.dirty = true;
      };
    // bring a picked mark into the open part of the map when the card would cover it
    const mark = p.kind === 'hub' ? { x: p.hub.x, y: p.hub.y } : p.kind === 'crossing' ? p : p.kind === 'beacon' ? this.plan.line().find((b) => b.id === p.id) : null;
    if (fresh && mark) {
      const [x, y] = this.toScreen(mark.x, mark.y);
      const r = this.card.getBoundingClientRect();
      const cr = this.canvas.getBoundingClientRect();
      const cardLeft = r.left - cr.left;
      const cardTop = r.top - cr.top;
      const phone = r.width > cr.width * 0.8;
      if ((phone && y > cardTop - 30) || (!phone && x > cardLeft - 30)) {
        const [tx, ty] = this.toTile(phone ? this.W / 2 : cardLeft / 2, phone ? cardTop / 2 : this.H / 2);
        this.animateTo(this.cx + mark.x - tx, this.cy + mark.y - ty, this.scale);
      }
    }
  }

  /** The road from you to a hub (the guide's way: onto the nearest open road node, then the open routes). */
  private roadTo(h: HubInfo): { tiles: number; minutes: number } | null {
    const pts = this.roadPoints(h.id);
    if (!pts) return null;
    let d = Math.hypot(pts[0][0] - this.g.p.x, pts[0][1] - this.g.p.y);
    for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return { tiles: Math.round(d), minutes: roadMinutes(d) };
  }

  private roadPoints(hubId: string): (readonly [number, number])[] | null {
    const g = this.g;
    const key = `${hubId}:${Math.round(g.p.x / 8)},${Math.round(g.p.y / 8)}`;
    if (this.route?.key === key) return this.route.pts;
    const node = this.plan.node(hubId);
    const h = this.plan.hub(hubId);
    if (!node || !h || !h.woven) return null;
    const nodes = this.plan.routes().nodes;
    let best: { pts: (readonly [number, number])[]; d: number } | null = null;
    for (const n of this.w.big.roads.nearestOpen(g.p.x, g.p.y, 3)) {
      const r = n === node.index ? { legs: [], cost: 0 } : this.w.big.roads.route(n, node.index);
      if (!r) continue;
      const d = Math.hypot(nodes[n].x - g.p.x, nodes[n].y - g.p.y) + r.cost;
      if (best && best.d <= d) continue;
      const pts: (readonly [number, number])[] = [[nodes[n].x, nodes[n].y]];
      for (const leg of r.legs) for (const p of leg.points) pts.push(p);
      pts.push([h.x, h.y]);
      best = { pts, d };
    }
    this.route = best ? { key, pts: best.pts } : null;
    return this.route?.pts ?? null;
  }

  // ------------------------------------------------------------------ drawing

  private loop = () => {
    if (!this.isOpen()) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.anim) {
      const a = this.anim;
      a.t = Math.min(1, a.t + 1 / 14);
      const e = 1 - Math.pow(1 - a.t, 3);
      this.scale = Math.exp(Math.log(a.s0) + (Math.log(a.s1) - Math.log(a.s0)) * e);
      this.cx = a.x0 + (a.x1 - a.x0) * e;
      this.cy = a.y0 + (a.y1 - a.y0) * e;
      this.clampView();
      if (a.t >= 1) this.anim = null;
      this.dirty = true;
    }
    if (this.fieldIt && !this.field) this.dirty = true;
    // (the ring round you breathes: a redraw every third frame when nothing else moves)
    if (++this.frame % 3 === 0) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
  };

  /** Draw now (tests and shots call it; the loop draws when something changed). */
  draw() {
    this.measure();
    this.clampView();
    const ctx = this.ctx;
    const { W, H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = hex(SEA);
    ctx.fillRect(0, 0, W, H);
    const stops = this.stops();
    const detail = detailAt(this.scale, stops);
    this.el.querySelectorAll<HTMLButtonElement>('[data-z]').forEach((b) => b.classList.toggle('on', +b.dataset.z! === nearestStop(this.scale, stops)));
    const where = this.plan.regionAt(this.g.p.x, this.g.p.y);
    const whereEl = this.el.querySelector<HTMLElement>('.rm-where')!;
    const whereText = where >= 0 ? `${this.plan.regionName(where)} · ${bandText(this.plan.groundBandAt(this.g.p.x, this.g.p.y))}` : '';
    if (whereEl.textContent !== whereText) whereEl.textContent = whereText;
    if (!this.field) {
      this.status.textContent = `Unrolling the map… ${Math.round(this.fieldDone * 100)}%`;
      this.status.hidden = false;
      return;
    }
    this.status.hidden = true;
    // the ground: the land's colours under the fog, the explored colour tiles, the fog (the parchment)
    const tile = (img: CanvasImageSource, side: number, smooth: boolean) => {
      ctx.imageSmoothingEnabled = smooth;
      const [x0, y0] = this.toScreen(0, 0);
      ctx.drawImage(img, x0, y0, SIZE * this.scale, SIZE * this.scale);
      void side;
    };
    tile(this.colourBase!, 0, true);
    tile(this.atlas, 0, this.scale < ATLAS_K * 2);
    if (detail === 2 && this.tiles) this.drawCrisp();
    const fog = this.fogLayer();
    if (fog) {
      tile(fog, 0, true);
      // rivers ink the parchment only: explored ground shows its own water
      this.throughFog(fog, (c, px) => {
        c.lineJoin = c.lineCap = 'round';
        c.strokeStyle = 'rgba(70,112,140,0.9)';
        for (const r of this.rivers) {
          c.lineWidth = Math.max(1.3 * px, r.w * 2);
          c.stroke(r.path);
        }
        // the coast's ink too: the field's coast is coarse, explored ground shows its own shore
        if (this.coast) {
          c.strokeStyle = 'rgba(58,48,36,0.8)';
          c.lineWidth = 1.4 * px;
          c.stroke(this.coast);
        }
      });
    }
    this.stateLayers();
    if (this.hazeMask) this.hatch(this.hazeMask, this.hatchHaze!, 'rgba(238,232,218,0.42)');
    if (this.lineMask) this.hatch(this.lineMask, this.hatchLine!, null);
    // paper grain over it all
    if (this.grain) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = ctx.createPattern(this.grain, 'repeat')!;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    this.drawLines(detail);
    this.drawRoads(detail);
    this.drawChain(detail);
    this.drawCrossings(detail);
    if (detail > 0) this.drawSeen();
    this.drawHubs(detail);
    this.drawLabels(detail);
    this.drawYou();
    this.drawScale();
  }

  /** The local zoom: each explored chunk's own colour tile, one pixel a tile. */
  private drawCrisp() {
    const ctx = this.ctx;
    const bits = exploredMask(this.g.s);
    const [x0, y0] = this.toTile(0, 0);
    const [x1, y1] = this.toTile(this.W, this.H);
    ctx.imageSmoothingEnabled = false;
    for (let cy = Math.max(0, Math.floor(y0 / 64)); cy <= Math.min(31, Math.floor(y1 / 64)); cy++)
      for (let cx = Math.max(0, Math.floor(x0 / 64)); cx <= Math.min(31, Math.floor(x1 / 64)); cx++) {
        const id = cy * EXPLORE_CN + cx;
        if (!isExplored(bits, id)) continue;
        const c = this.tiles!.tile(id);
        if (!c || c.width < 64) continue;
        const [sx, sy] = this.toScreen(cx * 64, cy * 64);
        // (a hair over, so no seam shows between two tiles)
        ctx.drawImage(c, sx, sy, 64 * this.scale + 0.5, 64 * this.scale + 0.5);
      }
  }

  /** A hatching drawn through a mask (the haze over unwoven lands, the line's hatching past it), with a wash. */
  private hatch(mask: HTMLCanvasElement, pattern: HTMLCanvasElement, wash: string | null) {
    const { W, H } = this;
    const s = this.scratch ?? (this.scratch = document.createElement('canvas'));
    if (s.width !== this.canvas.width || s.height !== this.canvas.height) ((s.width = this.canvas.width), (s.height = this.canvas.height));
    const c = s.getContext('2d')!;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    if (wash) {
      c.fillStyle = wash;
      c.fillRect(0, 0, W, H);
    }
    c.fillStyle = c.createPattern(pattern, 'repeat')!;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'destination-in';
    c.imageSmoothingEnabled = true;
    const [x0, y0] = this.toScreen(0, 0);
    c.drawImage(mask, x0, y0, SIZE * this.scale, SIZE * this.scale);
    c.globalCompositeOperation = 'source-over';
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(s, 0, 0);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** Lines drawn in tile space, kept only where the fog is (its alpha: the unexplored parchment). */
  private throughFog(fog: HTMLCanvasElement, fn: (ctx: CanvasRenderingContext2D, px: number) => void) {
    const s = this.scratch ?? (this.scratch = document.createElement('canvas'));
    if (s.width !== this.canvas.width || s.height !== this.canvas.height) ((s.width = this.canvas.width), (s.height = this.canvas.height));
    const c = s.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, s.width, s.height);
    const [x0, y0] = this.toScreen(0, 0);
    c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, x0 * this.dpr, y0 * this.dpr);
    fn(c, 1 / this.scale);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalCompositeOperation = 'destination-in';
    c.imageSmoothingEnabled = true;
    c.drawImage(fog, x0, y0, SIZE * this.scale, SIZE * this.scale);
    c.globalCompositeOperation = 'source-over';
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(s, 0, 0);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** In tile space: (ctx transform) so Path2D's tile coordinates land on the screen. */
  private tileSpace(fn: (ctx: CanvasRenderingContext2D, px: number) => void) {
    const ctx = this.ctx;
    ctx.save();
    const [x0, y0] = this.toScreen(0, 0);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, x0 * this.dpr, y0 * this.dpr);
    fn(ctx, 1 / this.scale);
    ctx.restore();
  }

  /** Land borders, districts' edges and the ridges' peaks (rivers and coasts: throughFog). */
  private drawLines(detail: number) {
    this.tileSpace((ctx, px) => {
      ctx.lineJoin = ctx.lineCap = 'round';
      if (detail > 0 && this.districtLines) {
        ctx.strokeStyle = 'rgba(58,48,36,0.25)';
        ctx.lineWidth = 1 * px;
        ctx.setLineDash([2 * px, 3 * px]);
        ctx.stroke(this.districtLines);
      }
      if (this.borders) {
        ctx.strokeStyle = 'rgba(92,40,30,0.55)';
        ctx.lineWidth = 1.6 * px;
        ctx.setLineDash([6 * px, 4 * px]);
        ctx.stroke(this.borders);
        ctx.setLineDash([]);
      }
    });
    // ridges: a peak every so often along each range (smaller ones closer in)
    if (detail === 2) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(60,46,34,0.7)';
    ctx.fillStyle = 'rgba(244,234,208,0.55)';
    ctx.lineWidth = 1;
    const every = detail === 0 ? 34 : 18;
    for (const r of this.plan.ranges()) {
      let next = every / 2;
      let along = 0;
      for (let i = 1; i < r.points.length; i++) {
        const [ax, ay] = r.points[i - 1];
        const [bx, by] = r.points[i];
        const seg = Math.hypot(bx - ax, by - ay);
        for (; next <= along + seg; next += every) {
          const t = seg ? (next - along) / seg : 0;
          const [sx, sy] = this.toScreen(ax + (bx - ax) * t, ay + (by - ay) * t);
          if (sx < -10 || sy < -10 || sx > this.W + 10 || sy > this.H + 10) continue;
          const h = (detail === 0 ? 4 : 6) + r.height * (detail === 0 ? 6 : 10);
          ctx.beginPath();
          ctx.moveTo(sx - h * 0.8, sy + h * 0.35);
          ctx.lineTo(sx, sy - h * 0.65);
          ctx.lineTo(sx + h * 0.8, sy + h * 0.35);
          ctx.fill();
          ctx.stroke();
        }
        along += seg;
      }
    }
    ctx.restore();
  }

  /** Roads tinted by the danger of their band against your level; closed ones dashed and pale; the way to your goal. */
  private drawRoads(detail: number) {
    const lvl = this.g.level('combat');
    const { edges } = this.plan.routes();
    const width = detail === 0 ? 1.6 : detail === 1 ? 2.6 : 3.6;
    this.tileSpace((ctx, px) => {
      ctx.lineJoin = ctx.lineCap = 'round';
      // a dark casing first, so a road reads over the land's colours as well as on parchment
      ctx.strokeStyle = 'rgba(30,22,14,0.55)';
      ctx.lineWidth = (width + 1.6) * px;
      for (const e of edges) if (e.open) ctx.stroke(edgePath(e));
      for (const e of edges) {
        const p = edgePath(e);
        if (!e.open) {
          ctx.strokeStyle = 'rgba(120,108,92,0.75)';
          ctx.lineWidth = Math.max(1, width - 0.8) * px;
          ctx.setLineDash([3 * px, 4 * px]);
          ctx.stroke(p);
          ctx.setLineDash([]);
          continue;
        }
        ctx.strokeStyle = DANGER[dangerFor(e.band, lvl)].color;
        ctx.lineWidth = width * px;
        if (e.kind === 'trail') ctx.setLineDash([4 * px, 2.5 * px]);
        ctx.stroke(p);
        ctx.setLineDash([]);
      }
      // the way to the goal: a gold dotted line along the road
      const pin = this.w.guide.pin;
      if (pin && !pin.arrived) {
        const pts = this.roadPoints(pin.hub);
        if (pts) {
          const path = new Path2D();
          path.moveTo(this.g.p.x, this.g.p.y);
          for (const [x, y] of pts) path.lineTo(x + 0.5, y + 0.5);
          ctx.strokeStyle = 'rgba(30,22,14,0.8)';
          ctx.lineWidth = (width + 3.2) * px;
          ctx.setLineDash([0.1 * px, (width + 5) * px]);
          ctx.stroke(path);
          ctx.strokeStyle = GOLD;
          ctx.lineWidth = (width + 1.6) * px;
          ctx.stroke(path);
          ctx.setLineDash([]);
        }
      }
    });
  }

  /** The Beacon Line (map2 §2.6): the chain's links (linked glow, lit dashed, cold a dotted gap) and its sites. */
  private drawChain(detail: number) {
    const ctx = this.ctx;
    const line = this.plan.line();
    ctx.save();
    ctx.lineCap = 'round';
    for (const l of chainLinks(line)) {
      const [ax, ay] = this.toScreen(l.from.x + 0.5, l.from.y + 0.5);
      const [bx, by] = this.toScreen(l.to.x + 0.5, l.to.y + 0.5);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      if (l.state === 'linked') {
        ctx.strokeStyle = 'rgba(255,190,70,0.35)';
        ctx.lineWidth = 9;
        ctx.stroke();
        ctx.strokeStyle = '#ffd36a';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(30,22,14,0.55)';
        ctx.lineWidth = 3.5;
        ctx.setLineDash(l.state === 'lit' ? [7, 5] : [1, 6]);
        ctx.stroke();
        ctx.strokeStyle = l.state === 'lit' ? '#ffb060' : 'rgba(236,226,206,0.95)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    for (const b of line) {
      const [x, y] = this.toScreen(b.x + 0.5, b.y + 0.5);
      if (x < -20 || y < -20 || x > this.W + 20 || y > this.H + 20) continue;
      beaconGlyph(ctx, x, y, b.linked ? 2 : b.lit ? 1 : 0, detail === 0 ? 1 : 1.25);
    }
    ctx.restore();
  }

  private crossings(detail: number) {
    return this.plan.routes().nodes.filter((n) => n.kind === 'crossing' && (detail > 0 || REALM_CROSSING_MAJOR.has(n.id)));
  }

  private drawCrossings(detail: number) {
    for (const n of this.crossings(detail)) {
      const [x, y] = this.toScreen(n.x + 0.5, n.y + 0.5);
      if (x < -20 || y < -20 || x > this.W + 20 || y > this.H + 20) continue;
      const kind = n.id.includes('ferry') ? 'ferry' : n.id === 'heronford' ? 'ford' : /stair|ladder|notch/.test(n.id) ? 'climb' : /road|path|causeway/.test(n.id) ? 'road' : 'bridge';
      crossingGlyph(this.ctx, x, y, kind, n.open, detail === 0 ? 0.85 : 1);
    }
  }

  /** The elites to show: regional ones seen this session, rolled ones awake now. */
  private elites(): { id: string; x: number; y: number; name: string; regional: boolean }[] {
    const out = [...this.seenElites].map(([id, e]) => ({ id, ...e, regional: true }));
    for (const m of this.g.monsters) if (m.elite && !m.dead && !m.def.regional && !unstirred(m)) out.push({ id: `m${m.id}`, x: m.x, y: m.y, name: '', regional: false });
    return out;
  }

  /** Camps, places and elites seen (the Land and Local zooms). */
  private drawSeen() {
    const ctx = this.ctx;
    const vis = (x: number, y: number) => x > -10 && y > -10 && x < this.W + 10 && y < this.H + 10;
    for (const c of this.w.awakeCamps?.() ?? []) {
      const [x, y] = this.toScreen(c.x + 0.5, c.y + 0.5);
      if (!vis(x, y)) continue;
      ctx.fillStyle = '#b8402a';
      ctx.strokeStyle = 'rgba(20,14,10,0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y + 4);
      ctx.lineTo(x - 6, y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    for (const p of this.seenPlaces.values()) {
      const [x, y] = this.toScreen(p.x + 0.5, p.y + 0.5);
      if (vis(x, y)) diamond(ctx, x, y, 5, '#ffd47a');
    }
    for (const e of this.elites()) {
      const [x, y] = this.toScreen(e.x, e.y);
      if (vis(x, y)) diamond(ctx, x, y, e.regional ? 6 : 4, e.regional ? REGIONAL_COLOR : ELITE_COLOR);
    }
  }

  private hubRadius(h: HubInfo, detail: number): number {
    return (h.kind === 'capital' ? 8 : h.kind === 'village' ? 5.5 : 6) * (detail === 0 ? 1 : 1.25);
  }

  /** The hubs' marks (their names are labels), the picked one ringed, the goal's flag. */
  private drawHubs(detail: number) {
    const ctx = this.ctx;
    const pin = this.w.guide.pin;
    const sel = this.sel?.kind === 'hub' ? this.sel.hub.id : null;
    for (const h of this.plan.hubs()) {
      const [x, y] = this.toScreen(h.x + 0.5, h.y + 0.5);
      if (x < -30 || y < -30 || x > this.W + 30 || y > this.H + 30) continue;
      const r = this.hubRadius(h, detail);
      if (sel === h.id) {
        ctx.strokeStyle = '#fff6d0';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, r + 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      hubGlyph(ctx, x, y, h.kind, r, h.woven, h.start);
      if (pin?.hub === h.id && !pin.arrived) flag(ctx, x + r * 0.6, y - r * 0.4);
    }
  }

  /**
   * Every name on the map, placed by priority so none covers another: you, the hubs, the lands (with their band, or an
   * unwoven land's turn and its work's progress), then, closer in, crossings, beacon sites, districts' bands, elites
   * and places. A name that finds no free spot is left out (it shows when you zoom in).
   */
  private drawLabels(detail: number) {
    const ctx = this.ctx;
    const L = new Labels(ctx, this.W, this.H);
    const lvl = this.g.level('combat');
    const bits = exploredMask(this.g.s);
    const hubs = [...this.plan.hubs()].sort((a, b) => rank(a) - rank(b));
    // the marks themselves are never covered
    const [yx, yy] = this.toScreen(this.g.p.x, this.g.p.y);
    L.reserve(yx - 9, yy - 9, 18, 18);
    for (const h of hubs) {
      const [x, y] = this.toScreen(h.x + 0.5, h.y + 0.5);
      const r = this.hubRadius(h, detail) + 2;
      L.reserve(x - r, y - r, 2 * r, 2 * r);
    }
    // hubs: the capital and the starts first; unwoven hubs after the lands' names
    const hubName = (h: HubInfo) => {
      const [x, y] = this.toScreen(h.x + 0.5, h.y + 0.5);
      if (x < -80 || y < -30 || x > this.W + 80 || y > this.H + 30) return;
      const r = this.hubRadius(h, detail);
      const known = isExplored(bits, (h.y >> 6) * EXPLORE_CN + (h.x >> 6));
      const size = h.kind === 'capital' ? 14 : detail === 0 ? 11 : 12;
      ctx.globalAlpha = h.woven ? 1 : 0.65;
      const at = [[0, -r - 10], [0, r + 11], [r + 6, 0, 'left'], [-r - 6, 0, 'right'], [r + 4, -r - 8, 'left'], [-r - 4, -r - 8, 'right'], [r + 4, r + 9, 'left'], [-r - 4, r + 9, 'right']];
      // (the capital is always named: over a neighbour's mark if it must)
      const ok = L.put(h.name, x, y, size, '#20160c', known || h.kind === 'capital' ? 'bold' : '', 0.3, 'Georgia, serif', at, h.kind === 'capital');
      ctx.globalAlpha = 1;
      if (ok && detail > 0) L.put(bandText(h.band), x, y, 10, DANGER[dangerFor(h.band, lvl)].ink, 'bold', 0, 'sans-serif', [[0, r + 10], [0, r + 22]]);
    };
    for (const h of hubs) if (h.woven) hubName(h);
    L.put('You', yx, yy, 11, '#0c2a4a', 'bold', 0, 'sans-serif', [[0, 18], [0, -18], [12, 0, 'left'], [-12, 0, 'right']]);
    const line = this.plan.line();
    if (detail === 0) {
      // the line's name by its front
      const at = lineFront(line)[0] ?? line.find((b) => b.root);
      if (at) {
        const [x, y] = this.toScreen(at.x, at.y);
        L.put('The Beacon Line', x, y, 11, '#6a3a10', 'italic bold', 0, 'Georgia, serif', [[0, -16], [0, 16], [40, -14], [-40, -14], [0, -30]]);
      }
    }
    // the lands
    const regions = this.plan.regions();
    const unwoven = new Map<number, UnwovenLand>(unwovenLands(this.plan, this.progress).map((u) => [u.region, u]));
    const size = detail === 0 ? 12 : detail === 1 ? 17 : 20;
    const spacing = detail === 0 ? 1.2 : 2.4;
    for (const r of regions) {
      const a = this.anchors[r.index];
      if (!a) continue;
      const [x, y] = this.toScreen(a.x, a.y);
      if (x < -150 || y < -60 || x > this.W + 150 || y > this.H + 60) continue;
      const u = unwoven.get(r.index);
      const sub = u ? (u.sealed ? 'Sealed' : detail === 0 ? u.turn : `${u.turn} · ${u.band}`) : `${bandText(r.band)}${r.role === 'frontier' && detail > 0 ? ' · past the line' : ''}`;
      const bar = u?.work && !u.sealed ? u.work : null;
      const subColor = u ? '#5e564a' : DANGER[dangerFor(r.band, lvl)].ink;
      const nameW = L.width(r.name.toUpperCase(), size, 'bold', spacing, 'Georgia, serif');
      const subW = L.width(sub, 11, u ? 'italic' : 'bold', 0, 'Georgia, serif');
      const w = Math.max(nameW, subW, bar ? 110 : 0) + 6;
      const h = size + 15 + (bar ? 13 : 0);
      for (const [dx, dy] of [[0, 0], [0, -24], [0, 24], [-50, 0], [50, 0], [0, -48], [0, 48]]) {
        const bx = x + dx;
        const by = y + dy;
        if (!L.free(bx - w / 2, by - size / 2 - 3, w, h)) continue;
        L.reserve(bx - w / 2, by - size / 2 - 3, w, h);
        ctx.globalAlpha = detail === 2 ? 0.6 : 1;
        label(ctx, r.name.toUpperCase(), bx, by, size, u ? '#5e564a' : '#3a2a1a', 'bold', spacing);
        label(ctx, sub, bx, by + size / 2 + 8, 11, subColor, u ? 'italic' : 'bold');
        if (bar) progressBar(ctx, bx - 14, by + size / 2 + 21, 76, bar.progress, bar.available);
        ctx.globalAlpha = 1;
        break;
      }
    }
    for (const h of hubs) if (!h.woven) hubName(h);
    if (detail === 0) return;
    for (const n of this.crossings(detail)) {
      const [x, y] = this.toScreen(n.x + 0.5, n.y + 0.5);
      if (x < -60 || y < -20 || x > this.W + 60 || y > this.H + 20) continue;
      L.reserve(x - 8, y - 8, 16, 16);
      ctx.globalAlpha = n.open ? 1 : 0.75;
      L.put(crossingText(n.id, n.open, 0).name, x, y, 11, n.open ? INK : '#5e564a', '', 0, 'Georgia, serif', [[0, 17], [0, -17], [12, 0, 'left'], [-12, 0, 'right']]);
      ctx.globalAlpha = 1;
    }
    for (const b of line) {
      const [x, y] = this.toScreen(b.x + 0.5, b.y + 0.5);
      if (x < -60 || y < -20 || x > this.W + 60 || y > this.H + 20) continue;
      L.put(cap(b.name), x, y, 11, b.linked ? '#5a3a08' : INK, 'italic', 0, 'Georgia, serif', [[0, 16], [0, -20], [14, 0, 'left'], [-14, 0, 'right']]);
    }
    for (const d of this.plan.districts()) {
      if (!regions[d.region]?.woven) continue;
      const [x, y] = this.toScreen(d.centre[0], d.centre[1]);
      if (x < -40 || y < -20 || x > this.W + 40 || y > this.H + 20) continue;
      const dz = DANGER[dangerFor(d.band, lvl)];
      const text = bandText(d.band);
      const w = L.width(text, 11, 'bold', 0, 'sans-serif') + 12;
      if (!L.free(x - w / 2, y - 8, w, 16)) continue;
      L.reserve(x - w / 2, y - 8, w, 16);
      chip(ctx, text, x, y, w, dz.ink);
    }
    // (the first town's hunting grounds, each with its own levels)
    if (detail === 2)
      for (const b of this.plan.firstGrounds()) {
        const [x, y] = this.toScreen(b.x, b.y);
        if (x < -40 || y < -20 || x > this.W + 40 || y > this.H + 20) continue;
        const text = bandText(b.band);
        const w = L.width(text, 11, 'bold', 0, 'sans-serif') + 12;
        if (!L.free(x - w / 2, y - 8, w, 16)) continue;
        L.reserve(x - w / 2, y - 8, w, 16);
        chip(ctx, text, x, y, w, DANGER[dangerFor(b.band, lvl)].ink);
      }
    for (const e of this.elites()) {
      if (!e.regional) continue;
      const [x, y] = this.toScreen(e.x, e.y);
      L.put(e.name, x, y, 11, '#5a1a10', 'bold', 0, 'Georgia, serif', [[0, -13], [0, 13]]);
    }
    if (detail === 2)
      for (const p of this.seenPlaces.values()) {
        const [x, y] = this.toScreen(p.x + 0.5, p.y + 0.5);
        L.put(p.name, x, y, 11, INK, 'italic', 0, 'Georgia, serif', [[0, -12], [0, 12]]);
      }
  }

  private drawYou() {
    const ctx = this.ctx;
    const [x, y] = this.toScreen(this.g.p.x, this.g.p.y);
    const t = performance.now() / 1000;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3) ** 2;
    ctx.beginPath();
    ctx.arc(x, y, 11 + 3 * Math.sin(t * 3) ** 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#5aa8ff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** A scale bar: a round number of tiles, and the minutes of walking it is. */
  private drawScale() {
    const ctx = this.ctx;
    const want = 120 / this.scale;
    const steps = [25, 50, 100, 200, 250, 500, 1000];
    const tiles = steps.find((s) => s >= want * 0.6) ?? 1000;
    const len = tiles * this.scale;
    const x = 14;
    const y = this.H - 16;
    ctx.save();
    ctx.fillStyle = 'rgba(244,234,208,0.85)';
    ctx.fillRect(x - 6, y - 16, len + 12, 24);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.lineTo(x + len, y - 4);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    const secs = tiles / 4.4;
    ctx.fillText(`${tiles} tiles · ${secs >= 60 ? `${Math.round(secs / 60)} min` : `${Math.round(secs)} s`} on foot`, x + len / 2, y - 6);
    ctx.restore();
  }
}

// ------------------------------------------------------------------ helpers

/** Crossings named at the realm zoom (the ones over barriers; land roads show from the Land zoom). */
const REALM_CROSSING_MAJOR = new Set(['brindle_bridge', 'old_span', 'ferrymans_bell', 'heronford', 'hoarbridge', 'fellstair', 'cinder_notch_s', 'cinder_notch_n', 'smokestair_s', 'smokestair_n', 'scald_ladder', 'threadbridge']);

const rank = (h: HubInfo) => (h.kind === 'capital' ? 0 : h.start ? 1 : h.woven ? 2 : 3);
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

function canvasOf(n: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return c;
}

const PATHS = new WeakMap<object, Path2D>();
function edgePath(e: { points: readonly (readonly [number, number])[] }): Path2D {
  let p = PATHS.get(e);
  if (!p) {
    p = new Path2D();
    e.points.forEach(([x, y], i) => (i ? p!.lineTo(x + 0.5, y + 0.5) : p!.moveTo(x + 0.5, y + 0.5)));
    PATHS.set(e, p);
  }
  return p;
}

function toPath(segs: Float32Array): Path2D {
  const p = new Path2D();
  for (let i = 0; i < segs.length; i += 4) {
    p.moveTo(segs[i], segs[i + 1]);
    p.lineTo(segs[i + 2], segs[i + 3]);
  }
  return p;
}

function hatchCanvas(gap: number, color: string, dir: 1 | -1): HTMLCanvasElement {
  const c = canvasOf(gap);
  const x = c.getContext('2d')!;
  x.strokeStyle = color;
  x.lineWidth = 1.2;
  x.beginPath();
  if (dir > 0) {
    x.moveTo(0, gap);
    x.lineTo(gap, 0);
    x.moveTo(-1, 1);
    x.lineTo(1, -1);
    x.moveTo(gap - 1, gap + 1);
    x.lineTo(gap + 1, gap - 1);
  } else {
    x.moveTo(0, 0);
    x.lineTo(gap, gap);
    x.moveTo(gap - 1, -1);
    x.lineTo(gap + 1, 1);
    x.moveTo(-1, gap - 1);
    x.lineTo(1, gap + 1);
  }
  x.stroke();
  return c;
}

/** Paper grain: a soft, deterministic noise tile (multiplied over the map). */
function grainCanvas(): HTMLCanvasElement {
  const n = 96;
  const c = canvasOf(n);
  const im = c.getContext('2d')!.createImageData(n, n);
  for (let k = 0; k < n * n; k++) {
    const v = 236 + ((Math.imul(k ^ 0x5bd1e995, 2654435761) >>> 26) & 15) + (k % 7 === 0 ? -6 : 0);
    im.data[k * 4] = v;
    im.data[k * 4 + 1] = v - 3;
    im.data[k * 4 + 2] = v - 10;
    im.data[k * 4 + 3] = 255;
  }
  c.getContext('2d')!.putImageData(im, 0, 0);
  return c;
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, style: string, spacing = 0, family = 'Georgia, serif') {
  if (!text) return;
  ctx.save();
  ctx.font = `${style} ${size}px ${family}`.trim();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (spacing) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = HALO;
  ctx.lineWidth = 3.5;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Name boxes already on the map this frame: a name goes where it covers none, or is left out. */
class Labels {
  private readonly boxes: number[] = [];
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly W: number,
    private readonly H: number,
  ) {}

  width(text: string, size: number, style: string, spacing: number, family: string): number {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `${style} ${size}px ${family}`.trim();
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
    const w = ctx.measureText(text).width;
    ctx.restore();
    return w;
  }

  free(x: number, y: number, w: number, h: number): boolean {
    // (wholly on the canvas: a name cut by the edge reads as another)
    if (x < 2 || y < 2 || x + w > this.W - 2 || y + h > this.H - 2) return false;
    const b = this.boxes;
    for (let i = 0; i < b.length; i += 4) if (x < b[i] + b[i + 2] && b[i] < x + w && y < b[i + 1] + b[i + 3] && b[i + 1] < y + h) return false;
    return true;
  }

  reserve(x: number, y: number, w: number, h: number) {
    this.boxes.push(x, y, w, h);
  }

  /** Write a name at the first free spot of `at` (offsets from x, y; 'left' / 'right': the text starts or ends there). */
  put(text: string, x: number, y: number, size: number, color: string, style: string, spacing: number, family: string, at: (number | string)[][], force = false): boolean {
    if (!text) return false;
    const w = this.width(text, size, style, spacing, family) + 4;
    const h = size + 4;
    const spots = at as [number, number, string?][];
    for (let i = 0; i < spots.length + (force ? 1 : 0); i++) {
      const forced = i === spots.length;
      const [dx, dy, align] = forced ? spots[0] : spots[i];
      let cx = align === 'left' ? x + dx + w / 2 : align === 'right' ? x + dx - w / 2 : x + dx;
      const cy = y + dy;
      // a forced name still keeps on the canvas
      if (forced) cx = Math.max(w / 2 + 2, Math.min(this.W - w / 2 - 2, cx));
      else if (!this.free(cx - w / 2, cy - h / 2, w, h)) continue;
      this.reserve(cx - w / 2, cy - h / 2, w, h);
      label(this.ctx, text, cx, cy, size, color, style, spacing, family);
      return true;
    }
    return false;
  }
}

/** A band's chip: a pale pill ringed and written in its danger's ink. */
function chip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, ink: string) {
  ctx.save();
  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = 'rgba(244,234,208,0.88)';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 8, w, 16, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(20,14,10,0.9)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function hubGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, kind: HubInfo['kind'], r: number, woven: boolean, start: boolean) {
  ctx.save();
  ctx.globalAlpha = woven ? 1 : 0.55;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#20160c';
  ctx.fillStyle = woven ? (kind === 'capital' ? '#ffd75a' : '#f4ead0') : '#cfc6b0';
  ctx.beginPath();
  if (kind === 'capital') {
    // a keep: a square with three merlons
    const s = r;
    ctx.moveTo(x - s, y + s * 0.8);
    ctx.lineTo(x - s, y - s * 0.5);
    for (let i = 0; i < 3; i++) {
      const lx = x - s + (i * 2 * s) / 2.5;
      ctx.lineTo(lx, y - s);
      ctx.lineTo(lx + s * 0.4, y - s);
      ctx.lineTo(lx + s * 0.4, y - s * 0.5);
      ctx.lineTo(lx + (2 * s) / 2.5, y - s * 0.5);
    }
    ctx.lineTo(x + s, y - s);
    ctx.lineTo(x + s, y + s * 0.8);
    ctx.closePath();
  } else if (kind === 'fort') {
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y - r);
    ctx.lineTo(x + r, y + r * 0.2);
    ctx.lineTo(x, y + r * 1.1);
    ctx.lineTo(x - r, y + r * 0.2);
    ctx.closePath();
  } else if (kind === 'outpost') {
    ctx.moveTo(x, y - r * 1.1);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r * 1.1);
    ctx.lineTo(x - r, y);
    ctx.closePath();
  } else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (start && kind !== 'capital') {
    ctx.strokeStyle = '#c08a1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r + 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function crossingGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, kind: string, open: boolean, k: number) {
  const r = 7 * k;
  ctx.save();
  ctx.fillStyle = open ? 'rgba(40,30,20,0.88)' : 'rgba(120,110,96,0.85)';
  ctx.strokeStyle = open ? '#e8d8a8' : '#d8d0c0';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = open ? '#f4ead0' : '#ece4d4';
  ctx.lineWidth = 1.5 * k;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const s = r * 0.55;
  if (kind === 'bridge') {
    ctx.arc(x, y + s * 0.9, s, Math.PI * 1.15, Math.PI * 1.85);
    ctx.moveTo(x - s, y + s * 0.2);
    ctx.lineTo(x + s, y + s * 0.2);
  } else if (kind === 'ferry') {
    ctx.moveTo(x - s, y);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x + s * 0.6, y + s * 0.6);
    ctx.lineTo(x - s * 0.6, y + s * 0.6);
    ctx.closePath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - s);
  } else if (kind === 'ford') {
    for (const dy of [-s * 0.35, s * 0.45]) {
      ctx.moveTo(x - s, y + dy);
      ctx.quadraticCurveTo(x - s / 2, y + dy - s * 0.5, x, y + dy);
      ctx.quadraticCurveTo(x + s / 2, y + dy + s * 0.5, x + s, y + dy);
    }
  } else if (kind === 'climb') {
    ctx.moveTo(x - s, y + s * 0.2);
    ctx.lineTo(x, y - s * 0.6);
    ctx.lineTo(x + s, y + s * 0.2);
    ctx.moveTo(x - s, y + s * 0.8);
    ctx.lineTo(x, y);
    ctx.lineTo(x + s, y + s * 0.8);
  } else {
    ctx.rect(x - s * 0.6, y - s * 0.6, s * 1.2, s * 1.2);
  }
  ctx.stroke();
  if (!open) {
    ctx.strokeStyle = '#a03020';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.75, y - r * 0.75);
    ctx.lineTo(x + r * 0.75, y + r * 0.75);
    ctx.stroke();
  }
  ctx.restore();
}

/** A beacon site: 0 cold (a grey brazier), 1 lit (a flame), 2 linked (a flame with a glow). */
function beaconGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, state: 0 | 1 | 2, k: number) {
  ctx.save();
  if (state === 2) {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 16 * k);
    gr.addColorStop(0, 'rgba(255,200,90,0.75)');
    gr.addColorStop(1, 'rgba(255,200,90,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(x, y, 16 * k, 0, Math.PI * 2);
    ctx.fill();
  }
  // the brazier's bowl
  ctx.fillStyle = state ? '#5a3a1a' : '#6a6052';
  ctx.strokeStyle = '#20160c';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 6 * k, y);
  ctx.lineTo(x + 6 * k, y);
  ctx.lineTo(x + 3.5 * k, y + 5 * k);
  ctx.lineTo(x - 3.5 * k, y + 5 * k);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (state) {
    ctx.fillStyle = state === 2 ? '#ffd36a' : '#ff9a40';
    ctx.beginPath();
    ctx.moveTo(x - 4 * k, y);
    ctx.quadraticCurveTo(x - 5 * k, y - 6 * k, x, y - 11 * k);
    ctx.quadraticCurveTo(x + 5 * k, y - 6 * k, x + 4 * k, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(244,234,208,0.9)';
    ctx.beginPath();
    ctx.moveTo(x - 3 * k, y - 2 * k);
    ctx.lineTo(x + 3 * k, y - 2 * k);
    ctx.stroke();
  }
  ctx.restore();
}

function flag(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = 'rgba(20,14,10,0.95)';
  ctx.lineWidth = 1.2;
  ctx.fillRect(x, y - 18, 2, 18);
  ctx.strokeRect(x, y - 18, 2, 18);
  ctx.beginPath();
  ctx.moveTo(x + 2, y - 18);
  ctx.lineTo(x + 13, y - 14);
  ctx.lineTo(x + 2, y - 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function progressBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, p: number, active: boolean) {
  ctx.save();
  ctx.fillStyle = 'rgba(244,234,208,0.9)';
  ctx.strokeStyle = 'rgba(58,48,36,0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 4, w, 8, 4);
  ctx.fill();
  ctx.stroke();
  if (p > 0) {
    ctx.fillStyle = active ? '#c88418' : '#8a7c66';
    ctx.beginPath();
    ctx.roundRect(x - w / 2 + 1, y - 3, Math.max(4, (w - 2) * p), 6, 3);
    ctx.fill();
  }
  ctx.restore();
  label(ctx, `${Math.round(p * 100)}%`, x + w / 2 + 16, y, 10, '#5e564a', 'bold', 0, 'sans-serif');
}

function workHtml(u: UnwovenLand): string {
  if (u.sealed) return '<p class="rm-note">Sealed. Nothing crosses into it yet.</p>';
  if (!u.work) return '';
  const w = u.work;
  const pct = Math.round(w.progress * 100);
  return `<div class="rm-sect">${esc(w.name)}</div>
    <div class="rm-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i><span>${pct}%</span></div>
    <p class="rm-note">${w.available ? 'The works may begin: the crews take goods now.' : 'Its turn has not come: the lands open one at a time.'}</p>
    <ul class="rm-needs">${w.goods.map((g) => `<li>${esc(g)}</li>`).join('')}${w.deed ? `<li>A deed: ${esc(w.deed)}</li>` : ''}</ul>`;
}

function legendHtml(): string {
  const sw = (c: string, dash = false) => `<i class="rm-sw" style="--c:${c}${dash ? ';--d:dashed' : ''}"></i>`;
  return `<span>${sw(DANGER[0].color)}Calm road</span><span>${sw(DANGER[1].color)}Fair</span><span>${sw(DANGER[2].color)}Hard</span><span>${sw('#8a7c66', true)}Closed</span>
    <span><i class="rm-ic rm-hub"></i>Hub</span><span><i class="rm-ic rm-cross"></i>Crossing</span><span><i class="rm-ic rm-fire"></i>Beacon</span>
    <span><i class="rm-ic rm-haze"></i>In the haze</span><span><i class="rm-ic rm-past"></i>Past the line</span><span><i class="rm-ic rm-parch"></i>Unexplored</span>`;
}
