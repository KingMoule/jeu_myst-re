// The Hearth's three evenings (docs/design/town/people.md §8 and §10, ticket B2-15): what is laid out in the yard before the
// inn while the supper is on (`townWire(g).supper`), by how full the pot was as Dusk began.
// - 2, a full pot: three long tables laid from end to end, a bench on each side, two strings of lanterns, a keg, a high fire.
// - 1, half: two tables, half the places laid, one string of lanterns.
// - 0, a thin evening: a small table with a cloth, two stools, two bowls, one lamp. Plain, never sad: the lamp is as warm.
// Nothing here blocks anybody (it is a picture, not a place), and nobody is drawn who is not there: the guests are the town's
// own adventurers (src/game/supper.ts), who stand along the benches. Where the things stand is game/supperyard.ts's, which the
// guests' places are read from too: move a thing there, never here.
//
// One sprite pixel is 1/16 tile, the anchor the bottom centre, as every prop. A thing that lies *on* a table is a sprite of
// its own with bare rows under it: it becomes a model that hangs at the table's height, and lies there in the classic view.
import type { TownPlan } from '../data/towns/types';
import { BENCHES, EVENINGS, KEG, LONG as LONG_TILES, SHORT as SHORT_TILES, STOOL as STOOL_AT, TABLES, potAt, yardSeats, type Look } from '../game/supperyard';
import type { SupperWire } from '../game/townkit';
import type { Spot } from './pastimes';
import { campfireSprite } from './roadcamps';
import { fromMatrix, type Palette } from './sprites';
import type { VoxelOpts } from './three/voxel';

/** What the renderer lends (its `croftHost` and `propHost`). */
export interface SupperHost {
  readonly three: boolean;
  readonly t: number;
  readonly night: number;
  draw(spr: HTMLCanvasElement, x: number, y: number, vox?: VoxelOpts): void;
  shadow(x: number, y: number, r: number): void;
  /** A light with its halo, `h` tiles up. */
  light(x: number, y: number, h: number, k: number, fire: boolean): void;
}
export interface GlowHost {
  /** A halo alone. */
  glow(x: number, y: number, h: number, rgb: string, k: number, r: number): void;
}
export { EVENINGS, type Look };

const PX = 1 / 16;
// ------------------------------------------------------------------------------------------------ the pictures
type Put = (x: number, y: number, w: number, h: number, c: string) => void;
/** A string matrix painted by rectangles. */
function art(w: number, h: number, paint: (p: Put) => void): string[] {
  const m = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  paint((x, y, a, b, c) => {
    for (let j = Math.max(0, y); j < Math.min(h, y + b); j++) for (let i = Math.max(0, x); i < Math.min(w, x + a); i++) m[j][i] = c;
  });
  return m.map((r) => r.join(''));
}

const PAL: Palette = {
  T: '#c08a52', t: '#a87443', d: '#7a5230', D: '#543722', // wood
  c: '#f4ead2', C: '#d9c8a2', r: '#c8463a', // cloth
  b: '#8a5a34', B: '#b57b48', s: '#e8963c', S: '#f6bd5e', // a bowl and its stew
  m: '#cdb48a', M: '#8f6a40', f: '#fff8e4', // a mug, its foam
  l: '#d99a4a', L: '#f0c27a', // bread
  w: '#f7f1dd', y: '#ffc44a', W: '#fff4c8', // a candle and its flame, a lantern's glass
  k: '#3a3230', K: '#5c524e', i: '#241e1e', // iron
  g: '#6f9a4a',
};
/** How high a table's top is, in pixels. */
const TOP = 8;
/** In the classic view a table shows its top, as deep as it is in 3D; the 3D view has that from the model itself. */
const DEEP = 8;

/** A trestle table `w` pixels long, with a cloth down its middle or not. */
function tableRows(w: number, solid: boolean, cloth: boolean): string[] {
  const deep = solid ? 1 : DEEP;
  return art(w, TOP + deep - 1, (p) => {
    p(0, 0, w, deep, 'T');
    for (let x = 11; !solid && x < w; x += 12) p(x, 0, 1, deep, 't');
    if (cloth) p(3, 0, w - 6, deep, 'c');
    p(0, deep, w, 1, 't');
    if (cloth) { p(3, deep, w - 6, 3, 'C'); for (let x = 3; x < w - 3; x += 4) p(x, deep + 2, 2, 1, 'r'); }
    for (const x of w > 30 ? [2, (w >> 1) - 1, w - 5] : [2, w - 5]) p(x, deep + (cloth ? 3 : 1), 3, TOP, 'd');
  });
}
const benchRows = (w: number, solid: boolean): string[] =>
  art(w, solid ? 5 : 7, (p) => {
    const deep = solid ? 1 : 3;
    p(0, 0, w, deep, 'T');
    p(0, deep, w, 1, 'd');
    for (const x of [3, w - 6]) p(x, deep + 1, 3, 4, 'D');
  });

/** What stands on a table: each thing by its left edge, its foot on the row given. */
const THINGS: Record<string, (p: Put, x: number, y: number) => void> = {
  bowl: (p, x, y) => { p(x, y - 2, 5, 1, 's'); p(x + 1, y - 2, 2, 1, 'S'); p(x, y - 1, 5, 1, 'B'); p(x + 1, y, 3, 1, 'b'); },
  mug: (p, x, y) => { p(x, y - 3, 3, 1, 'f'); p(x, y - 2, 3, 3, 'm'); p(x, y - 1, 3, 1, 'M'); },
  loaf: (p, x, y) => { p(x + 1, y - 2, 6, 1, 'L'); p(x, y - 1, 8, 2, 'l'); p(x + 2, y - 2, 1, 1, 'l'); p(x + 5, y - 2, 1, 1, 'l'); },
  candle: (p, x, y) => { p(x, y - 6, 2, 1, 'W'); p(x, y - 5, 2, 1, 'y'); p(x, y - 4, 2, 4, 'w'); p(x - 1, y, 4, 1, 'k'); },
  greens: (p, x, y) => { p(x, y - 2, 5, 2, 'g'); p(x + 1, y - 2, 1, 1, 'r'); p(x + 3, y - 1, 1, 1, 'r'); p(x, y, 5, 1, 'b'); },
  lamp: (p, x, y) => { p(x + 2, y - 9, 2, 1, 'k'); p(x + 1, y - 8, 4, 1, 'k'); p(x, y - 7, 6, 1, 'k'); p(x + 1, y - 6, 4, 5, 'y'); p(x + 2, y - 5, 2, 3, 'W'); p(x, y - 1, 6, 2, 'k'); },
};
type Laid = readonly (readonly [keyof typeof THINGS & string, number])[];
/** One line of things along a table, `up` rows of nothing under them. */
const laidRows = (w: number, up: number, things: Laid): string[] =>
  art(w, 10 + up, (p) => { for (const [id, x] of things) THINGS[id](p, x, 9); });

/** A string of `n` lanterns between two poles. `at`: where each hangs (written for the halos), in pixels from the middle and up. */
const STRING_W = 118, STRING_H = 31;
const ropeAt = (x: number) => { const u = x / (STRING_W - 1); return Math.round(2 + 20 * u * (1 - u)); };
const lanternX = (i: number, n: number) => Math.round(((i + 0.5) * (STRING_W - 8)) / n) + 4;
const stringRows = (n: number): string[] =>
  art(STRING_W, STRING_H, (p) => {
    for (const x of [0, STRING_W - 2]) { p(x, 0, 2, STRING_H, 'd'); p(x, 0, 2, 1, 'T'); }
    for (let x = 2; x < STRING_W - 2; x++) p(x, ropeAt(x), 1, 1, 'D');
    for (let i = 0; i < n; i++) {
      const x = lanternX(i, n), y = ropeAt(x);
      p(x - 1, y + 1, 3, 1, 'k'); p(x - 2, y + 2, 5, 4, i % 3 === 1 ? 's' : 'y'); p(x - 1, y + 3, 3, 2, 'W'); p(x - 1, y + 6, 3, 1, 'k');
    }
  });

/** The pot itself, on three legs over its fire: `fill` 2 heaped, 1 half down, 0 near its bottom (the dark of it shows). */
const potRows = (fill: Look): string[] =>
  art(18, 18, (p) => {
    p(2, 1, 14, 1, 'K'); p(1, 2, 16, 2, 'i'); p(1, 4, 16, 1, 'K');
    if (fill === 2) { p(3, 0, 12, 1, 'S'); p(2, 1, 14, 3, 's'); p(5, 1, 3, 1, 'S'); p(11, 2, 2, 1, 'g'); p(8, 3, 2, 1, 'L'); }
    else if (fill === 1) { p(3, 3, 12, 1, 's'); p(6, 3, 3, 1, 'S'); }
    else p(5, 3, 8, 1, 's');
    p(1, 5, 16, 5, 'k'); p(2, 10, 14, 2, 'k'); p(4, 12, 10, 1, 'i'); p(3, 5, 2, 5, 'K');
    for (const x of [2, 14]) p(x, 11, 2, 7, 'i');
  });
const kegRows = (): string[] =>
  art(14, 15, (p) => {
    p(2, 0, 10, 1, 'B'); p(1, 1, 12, 9, 'b'); p(2, 10, 10, 1, 'b'); p(1, 3, 12, 1, 'K'); p(1, 7, 12, 1, 'K'); p(6, 8, 2, 3, 'y');
    p(0, 11, 14, 1, 'T'); p(1, 12, 2, 3, 'd'); p(11, 12, 2, 3, 'd');
  });
const stoolRows = (): string[] => art(8, 6, (p) => { p(0, 0, 8, 1, 'T'); p(0, 1, 8, 1, 'd'); p(1, 2, 2, 4, 'D'); p(5, 2, 2, 4, 'D'); });

const spr = (key: string, rows: () => string[]) => fromMatrix(`supper:${key}`, rows, PAL);

// ------------------------------------------------------------------------------------------------ the evening
const TABLE: VoxelOpts = { flat: true, maxHalf: 5 };
const BENCH: VoxelOpts = { flat: true, maxHalf: 2 };
const LAID: VoxelOpts = { maxHalf: 2, ao: false, air: true };
const THIN: VoxelOpts = { maxHalf: 1, ao: false };
const ROUND: VoxelOpts = { maxHalf: 7 }, KEG_VOX: VoxelOpts = { maxHalf: 5 }, STOOL: VoxelOpts = { maxHalf: 4 };

/** A thing of the evening: where (offsets in tiles from the yard's meeting tile), how, and the second of the laying it comes at. */
interface Thing {
  y: number;
  /** Laid once this many seconds of the evening went by. */
  from: number;
  f: () => void;
}
const LONG = LONG_TILES * 16, SHORT = SHORT_TILES * 16;
const FULL_N: Laid = [['mug', 1], ['bowl', 6], ['bowl', 14], ['candle', 21], ['loaf', 25], ['bowl', 35], ['mug', 41]];
const FULL_S: Laid = [['bowl', 2], ['greens', 9], ['mug', 16], ['bowl', 20], ['mug', 27], ['bowl', 31], ['loaf', 36]];
const HALF_N: Laid = [['bowl', 7], ['candle', 21], ['bowl', 32]];
const HALF_S: Laid = [['mug', 12], ['loaf', 26]];
const THIN_N: Laid = [['lamp', 8]];
const THIN_S: Laid = [['bowl', 1], ['bowl', 16]];
/** The strings' middles, from the yard's meeting tile. */
const STRINGS: readonly number[] = [-1.3, -8.8];
const STRING_Y = 0.95;
/** Seconds it takes to lay the yard (and to clear it), a thing at a time. */
const LAY = 7;

const SEATS = ([0, 1, 2] as const).map(yardSeats);
/** On a thin evening they draw the two stools up to the table, this far down their tile. */
const DRAWN_UP = 0.2;
/** The classic view shows a table's top over its front: who sits behind it is drawn this much further back, or a hat is all one sees. */
const CLEAR = 0.32;
/** The same places as somewhere to sit (pastimes.ts): on the bench before them, those south of the table with their back to us. */
const spotsOf = (flat: boolean): readonly (readonly Spot[])[] => SEATS.map((seats, look) =>
  seats.map((s, i) => {
    const north = s.y < 1, bench = (north ? 1.5 + BENCHES[0] + 0.02 : 1.5 + BENCHES[1] + 0.02) - (s.y + 0.5);
    return { fire: NaN, wall: 0, seat: { id: 100 + look * 100 + i, dx: 0, dy: look ? bench - (flat && north ? CLEAR : 0) : DRAWN_UP, back: !north, table: s.face } };
  }),
);
const SPOTS = spotsOf(false), FLAT_SPOTS = spotsOf(true);

export class Supper {
  /** Testing: an evening set by hand; null: as the wire tells it. */
  look: Look | null = null;
  private shown: Look | null = null;
  /** Is anything of it standing in the yard? */
  get out(): boolean {
    return this.shown !== null;
  }
  /** Seconds of the laying done: it runs on while the supper is on, and back once it is over. */
  private laid = 0;
  private was = NaN;
  private ox = 0;
  private oy = 0;
  private things: Thing[] = [];
  private host: SupperHost | null = null;
  private halo: GlowHost | null = null;

  /** Each frame: `t` the picture's seconds. A page that opens in mid-supper finds the yard laid. */
  update(town: { plan: TownPlan; x: number; y: number } | null, wire: SupperWire | undefined, now: number, t: number) {
    const dt = Number.isNaN(this.was) ? 0 : Math.max(0, Math.min(0.5, t - this.was));
    this.was = t;
    this.pulled = 0;
    const yard = town?.plan.meet.hearth_yard;
    if (!town || !yard) return void ((this.shown = null), (this.laid = 0));
    this.ox = town.x + yard[0] + 0.5;
    this.oy = town.y + yard[1];
    const look = this.look ?? wire?.look ?? null;
    if (look !== null && look !== this.shown) {
      const late = this.look !== null || !wire || now - wire.at > LAY;
      this.shown = look;
      this.laid = late ? LAY : 0;
      this.things = [];
    }
    if (this.shown === null) return;
    this.laid = look === null ? this.laid - dt : Math.min(LAY, this.laid + dt);
    if (this.laid <= 0 && look === null) this.shown = null;
  }

  /** Adds what stands in the yard to the frame's y-sorted list: the same objects every frame. */
  drawables(list: { y: number; f: () => void }[], host: SupperHost, halo: GlowHost, inView: (x: number, y: number) => boolean) {
    if (this.shown === null || !(inView(this.ox, this.oy) || inView(this.ox - 11, this.oy + 2) || inView(this.ox - 5, this.oy + 2))) return;
    if (!this.things.length || this.host !== host) {
      this.host = host;
      this.halo = halo;
      this.things = this.lay(this.shown);
      this.at = [this.ox, this.oy];
    } else if (this.at[0] !== this.ox || this.at[1] !== this.oy) this.things = [];
    for (const d of this.things) if (this.laid >= d.from) list.push(d);
  }
  private at: [number, number] = [NaN, NaN];

  /** The place at a table one who stands at (x, y) sits down at, once the yard is laid; null: none. */
  seatAt(x: number, y: number): Spot | null {
    if (this.shown === null || this.laid < LAY - 0.5) return null;
    const dx = Math.floor(x - this.ox + 0.5), dy = Math.floor(y - this.oy), seats = SEATS[this.shown];
    for (let i = 0; i < seats.length; i++) if (seats[i].x === dx && seats[i].y === dy) return (this.host?.three === false ? FLAT_SPOTS : SPOTS)[this.shown][i];
    return null;
  }
  /** One sits at (x, y), before they are drawn: on a thin evening one of the two stools goes under them. */
  sitDown(x: number, y: number) {
    if (this.shown !== 0 || this.pulled > 1 || !this.host) return;
    this.pulled++;
    // (a model as deep as they are: in the 3D view it stands behind their knees, or it would cover them to the chin)
    this.host.draw(spr('stool', stoolRows), x, this.host.three ? y - 0.3 : y, STOOL);
  }
  /** Stools drawn up to the table in this frame. */
  private pulled = 0;

  /** Which way one who stands still at (x, y) looks: to the table they are at (-1 left, 1 right); 0: at none. */
  faceAt(x: number, y: number): -1 | 0 | 1 {
    if (this.shown === null) return 0;
    const dx = Math.floor(x - this.ox + 0.5), dy = Math.floor(y - this.oy);
    for (const s of SEATS[this.shown]) if (s.x === dx && s.y === dy) return s.face;
    return 0;
  }

  private lay(look: Look): Thing[] {
    const h = this.host!, halo = this.halo!, { ox, oy } = this, out: Thing[] = [], e = EVENINGS[look], solid = h.three;
    /** Every thing comes a moment after the last. */
    const n = () => Math.min(LAY - 0.5, 0.15 * out.length);
    const put = (dx: number, dy: number, s: HTMLCanvasElement, vox: VoxelOpts, sort = dy) => { const x = ox + dx, y = oy + dy; out.push({ y: oy + sort, from: n(), f: () => h.draw(s, x, y, vox) }); };
    const k = () => 0.7 + 0.3 * h.night;
    // the classic view draws a table's top above its front: what lies on it lies a little higher, in two lines
    const [back, front] = solid ? [-0.16, 0.16] : [0, 0], [upN, upS] = solid ? [TOP, TOP] : [TOP + 5, TOP + 1], feet = solid ? 0 : 0.28;
    const w = look ? LONG : SHORT;
    for (let i = 0; i < e.tables; i++) {
      const [dx, dy] = TABLES[i], x = ox + dx, y = oy + dy, full = look === 2;
      out.push({ y: y - 0.45, from: n(), f: () => h.shadow(x, y, look ? 2.6 : 1.4) });
      if (look) put(dx, dy + BENCHES[0], spr(`bench:${solid}`, () => benchRows(LONG - 4, solid)), BENCH);
      put(dx, dy + feet, spr(`table:${w}:${solid}:${full || !look}`, () => tableRows(w, solid, full || !look)), TABLE, dy);
      const [N, S] = look === 2 ? [FULL_N, FULL_S] : look ? [HALF_N, HALF_S] : [THIN_N, THIN_S];
      put(dx, dy + back + feet, spr(`laid:${look}:n:${solid}`, () => laidRows(w, upN, N)), LAID, dy + 0.01);
      put(dx, dy + front + feet, spr(`laid:${look}:s:${solid}`, () => laidRows(w, upS, S)), LAID, dy + 0.02);
      if (look) put(dx, dy + BENCHES[1] + feet, spr(`bench:${solid}`, () => benchRows(LONG - 4, solid)), BENCH);
      // (the guests, north of the table, are drawn first: a stool somebody drew up is not here)
      else for (const s of [-1, 1]) {
        const sx = x + s * STOOL_AT, left = s < 0 ? 0 : 1;
        out.push({ y: y + 0.1, from: n(), f: () => { if (this.pulled <= left) h.draw(spr('stool', stoolRows), sx, y + 0.1, STOOL); } });
      }
      // a table has one light: the candle in its middle, or the one lamp of a thin evening, which is no weaker
      const hh = (TOP + 6) * PX;
      out.push({ y: y + 0.03, from: n(), f: () => h.light(x, y, hh, (look ? 1.1 : 1.4) * k(), false) });
    }
    for (let i = 0; i < e.strings; i++) {
      const dx = STRINGS[i], x = ox + dx, y = oy + STRING_Y;
      put(dx, STRING_Y, spr(`string:${e.lanterns}`, () => stringRows(e.lanterns)), THIN);
      const hang = Array.from({ length: e.lanterns }, (_, j) => { const a = lanternX(j, e.lanterns); return [x + (a + 0.5 - STRING_W / 2) * PX, (STRING_H - ropeAt(a) - 4) * PX] as const; });
      out.push({ y: y + 0.01, from: n(), f: () => { for (let j = 0; j < hang.length; j++) halo.glow(hang[j][0], y, hang[j][1], '255,196,104', k() * (1.5 + 0.1 * Math.sin(h.t * 2 + j * 1.7 + i)), 0.85); } });
      out.push({ y: y + 0.02, from: n(), f: () => { h.light(x - 1.7, y + 0.5, 1.4, 1.5 * k(), false); h.light(x + 1.7, y + 0.5, 1.4, 1.5 * k(), false); halo.glow(x, y + 0.9, 0.6, '255,170,84', 0.8 * k(), 4.2); } });
    }
    // the pot everybody gave to, as full as they made it
    const [potX, py] = potAt(look), fire = look ? 0.9 : 0.55, pot = ox + potX;
    out.push({ y: oy + py - 0.02, from: n(), f: () => { h.draw(campfireSprite(Math.floor(h.t * 6) & 1), pot, oy + py + 0.12); h.light(pot, oy + py + 0.1, 0.3, fire * k(), true); } });
    put(potX, py, spr(`pot:${look}`, () => potRows(look)), ROUND);
    if (look === 2) put(KEG[0], KEG[1], spr('keg', kegRows), KEG_VOX);
    return out;
  }
}
