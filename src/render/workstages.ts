// TODO(R1.3): work sites read solo World lists (stations, decor, nodes); the big world has them per chunk
import type { GameWorld } from '../game/worldlike';
import { T } from '../game/world';
import { worksIn } from '../game/works';

/**
 * Stonewright works in the world (docs/design/stonewright.md ticket 5): each work's site rises course by course. The stage
 * drawn is the number of finished courses: 0 a bare plinth staked out, 1 the footing, 2 the wall, 3 the crown (finished).
 * Pure data and placement (no DOM): the renderer turns the matrices into sprites through fromMatrix and drawSprite, so
 * in 3D they become voxel models like everything else standing in the world.
 */

/** The stage drawn for a work with `courses` finished courses (0-3; anything else is clamped). */
export function workStage(courses: number): 0 | 1 | 2 | 3 {
  if (!(courses > 0)) return 0;
  return courses >= 3 ? 3 : (Math.floor(courses) as 1 | 2);
}

/** Shared palette keys: s/S/d stone (mid, light, dark), k a joint, m moss, w/W a stake (and its head), g a carved mark. */
export type StagePalette = Record<'s' | 'S' | 'd' | 'k' | 'm' | 'w' | 'W' | 'g', string> & {
  /** Running water: its body, its lit streaks, its foam (the mill-race alone). */
  a?: string;
  A?: string;
  f?: string;
};

/* ---- Brindle Waystone (fieldstone): a stepped base, a coursed shaft, a capped top carved with the brindle mark. */
const WAY_PLINTH = ['SSSSSSSSSSSSSs', 'sssskssssksssd', 'ddmddddddddmmd'];
const WAY_FOOT = ['..SSSSSSSSSs..', '..sskssskssd..', '.SSSSSSSSSSSs.', '.ssksssskssdd.', ...WAY_PLINTH];
const WAY_SHAFT = ['...Sssssssd...', '...Sssssssd...', '...Ssssssdd...'];
const WAY_JOINT = '...kkkkkkkk...';

const WAYSTONE: string[][] = [
  // 0: the plinth, staked out, a first block waiting on it
  ['W............W', 'w............w', 'w............w', 'w.....SSs....w', 'w.....ssd....w', ...WAY_PLINTH],
  // 1: the footing, the next block set where the shaft will rise
  ['......SSs.....', '......ssd.....', ...WAY_FOOT],
  // 2: the wall: half the shaft, a block not yet bedded on its ragged top
  ['.......SSd....', '...SSsdSssd...', WAY_JOINT, ...WAY_SHAFT, WAY_JOINT, ...WAY_SHAFT, ...WAY_FOOT],
  // 3: the crown: the full shaft under its cap, the brindle mark carved in a band
  [
    '.....SSsd.....',
    '....SSSssd....',
    '...SSSSsssd...',
    WAY_JOINT,
    '...Sssggssd...',
    '...Ssgssgsd...',
    '...Sssggssd...',
    WAY_JOINT,
    ...WAY_SHAFT,
    WAY_JOINT,
    ...WAY_SHAFT,
    ...WAY_FOOT,
  ],
];

/* ---- Fen Footing (fenslate): a broad slate pier bedded in the mire, a wall course over it, coping and two bollards. */
const FEN_FOOT = ['SSSSSSSSSSSSSSSSSSSSSs', 'sssksssssksssssksssssd', 'kkkkkkkkkkkkkkkkkkkkkk', 'sssssksssssksssssksssd', 'ddmmddddddddddddmddmmd'];
const FEN_WALL = ['.SSSSSSSSSSSSSSSSSSSs.', '.sssssksssssssksssssd.', '.sssssksssssssksssssd.', '.kkkkkkkkkkkkkkkkkkkk.'];

const FOOTING: string[][] = [
  // 0: stakes at the corners, the first slabs laid in the mud
  ['W....................W', 'w....................w', 'w....................w', 'wSSSSs..SSSSs...SSSs.w', 'ddmddddddddddddddmdddd'],
  // 1: the footing course, the stakes still marking the wall to come
  ['W....................W', 'w....................w', 'w...........SSs......w', 'w...........ssd......w', ...FEN_FOOT],
  // 2: the wall course over it, a slab waiting on top
  ['.....SSSs.............', '.....sssd.............', ...FEN_WALL, ...FEN_FOOT],
  // 3: the crown: coping along the top, a bollard at each end
  ['..SS..............SS..', '.SSsd............SSsd.', '.Ssdd............Ssdd.', 'SSSSSSSSSSSSSSSSSSSSSs', 'dddddddddddddddddddddd', ...FEN_WALL, ...FEN_FOOT],
];

/*
 * ---- Mill-race (fieldstone and pine, ML4): the Fen Footing's masonry in two cheeks with a planked sluice between them,
 * dry until the crown lets the brook through. Its water runs the model's whole depth, so 3D shows a channel from above.
 */
const RACE_FOOT = ['SSSSSSw........wSSSSSs', 'ssskssw........wsksssd', 'kkkkkkw........wkkkkkk', 'sksssswkkkkkkkkwssskss', 'ddmmddddddddddddddmmdd'];
const RACE_WALL = ['.SSSSSW........WSSSSs.', '.sskssw........wsskss.', '.ssksdw........wsskss.', '.kkkkkw........wkkkkk.'];

const RACE: string[][] = [
  FOOTING[0],
  // 1: the two footings, the sluice's planks set between them, the bed laid
  ['W....................W', 'w....................w', 'w.....W........W.....w', 'w.....w........w.....w', ...RACE_FOOT],
  // 2: the cheeks at height, a slab waiting on one; the channel still dry
  ['..SSSs................', '..sssd................', ...RACE_WALL, ...RACE_FOOT],
  // 3: the crown: coping and bollards, and the brook running through and over the sill
  [
    '..SS..............SS..',
    '.SSsd.W........W.SSsd.',
    '.Ssdd.w........w.Ssdd.',
    'SSSSSSw........wSSSSSs',
    'ddddddwAAAAAAAAwdddddd',
    '.SSSSSwaAaaaAaawSSSSs.',
    '.ssksswaAaaaAaawsskss.',
    '.ssksdwaaaAaaaawsskss.',
    '.kkkkkwaaaAaaAawkkkkk.',
    'SSSSSSwaAaaaaAawSSSSSs',
    'sssksswaAaaAaaawsksssd',
    'kkkkkkwaaaaAaaawkkkkkk',
    'skssssfAffAfAffssskssd',
    'ddmmddffffffffffddmmdd',
  ],
];

/* ---- Warren Fence (fenslate and iron, ML4): a low slate sill, posts set in it, iron wire strung from post to post. */
const FENCE_SILL = ['SSSSSSSSSSSSSSSSSSSSSs', 'ddmmddddddddddddmddmmd'];
const FENCE_POSTS = 'ww........ww........ww';
const FENCE_WIRE = 'wwggggggggwwggggggggww';
const FENCE_BARBS = 'ww..g..g..ww..g..g..ww';

const FENCE: string[][] = [
  // 0: two stakes and the first slabs of the sill
  ['W....................W', 'w....................w', 'wSSSs...SSSs....SSSs.w', 'ddmddddddddddddddmdddd'],
  // 1: the sill laid, the posts' stumps in it
  ['WW........WW........WW', FENCE_POSTS, FENCE_POSTS, ...FENCE_SILL],
  // 2: the posts at height, one wire strung
  ['WW........WW........WW', FENCE_POSTS, FENCE_POSTS, FENCE_POSTS, FENCE_POSTS, FENCE_WIRE, FENCE_POSTS, FENCE_POSTS, ...FENCE_SILL],
  // 3: the crown: three wires, barbs between them, the posts capped
  [
    'WW........WW........WW',
    'WW........WW........WW',
    FENCE_WIRE,
    FENCE_BARBS,
    FENCE_POSTS,
    FENCE_WIRE,
    FENCE_BARBS,
    FENCE_POSTS,
    FENCE_WIRE,
    FENCE_POSTS,
    ...FENCE_SILL,
  ],
];

/**
 * The fence in 3D: a wire one sprite pixel high is a bar as thick as a rail there, so the posts stand alone (the sprite
 * without its `g`) and the wire is a second model at a third of the size, strung between them.
 */
const WIRE_FINE = 3;
function fenceWire(rows: string[]): string[] {
  const w = rows[0].length * WIRE_FINE;
  const out = Array.from({ length: rows.length * WIRE_FINE }, () => new Array<string>(w).fill('.'));
  rows.forEach((row, y) => {
    if (row !== FENCE_WIRE) return;
    const barbs = rows[y + 1] === FENCE_BARBS;
    for (let x = 3; x < w - 3; x++) {
      // between two posts (10 pixels apart) the wire hangs a hair lower in the middle
      const u = ((x - 3) % (10 * WIRE_FINE)) / (10 * WIRE_FINE);
      const at = y * WIRE_FINE + 1 + (u > 0.3 && u < 0.7 ? 1 : 0);
      out[at][x] = 'g';
      // a barb: a short twist standing up from the wire
      if (barbs && (x - 3) % 10 === 5) out[at - 1][x] = out[at + 1][x + 1] = 'g';
    }
  });
  return out.map((r) => r.join(''));
}

/** The same rows without their wire. */
const bare = (rows: string[]) => rows.map((r) => r.replace(/g/g, '.'));

export interface WorkLook {
  /** Matrices per stage (0-3). */
  stages: string[][];
  pal: StagePalette;
  /** Voxel depth (half-thickness in pixels; 3D). */
  half: number;
  /** 3D: per stage, the rows drawn instead of `stages`, and its fine wire (null: none), `WIRE_FINE` pixels to one. */
  solid?: { stages: string[][]; wire: (string[] | null)[]; fine: number; pal: Record<string, string> };
}

/** Each work's look by id (works without one are not drawn). */
export const WORK_LOOKS: Record<string, WorkLook> = {
  wk_brindle_way: {
    stages: WAYSTONE,
    pal: { s: '#b8b09c', S: '#d6cfbc', d: '#8c846f', k: '#958c78', m: '#5a7a3a', w: '#6a4a2c', W: '#c8a070', g: '#c9923a' },
    half: 4,
  },
  wk_fen_footing: {
    stages: FOOTING,
    pal: { s: '#6a7676', S: '#8a9898', d: '#4a5454', k: '#535e5e', m: '#4f6a3a', w: '#5a4028', W: '#a8835a', g: '#c9923a' },
    half: 6,
  },
  // ML4: the working works wear the same course-by-course stages in their own stone and timber
  wk_greenwood_millrace: {
    stages: RACE,
    pal: { s: '#a8a08c', S: '#c8c0aa', d: '#7c7460', k: '#857c68', m: '#5f7a3c', w: '#7a5634', W: '#c9a070', g: '#c9923a', a: '#3a78a4', A: '#6fa8c8', f: '#c4dce4' },
    half: 5,
  },
  wk_mire_fence: {
    stages: FENCE,
    pal: { s: '#5e6a6a', S: '#7e8c8c', d: '#424c4c', k: '#4b5656', m: '#4f6a3a', w: '#6a4a30', W: '#a8835a', g: '#b4b8c4' },
    half: 1,
    solid: { stages: FENCE.map(bare), wire: FENCE.map((m) => (m.includes(FENCE_WIRE) ? fenceWire(m) : null)), fine: WIRE_FINE, pal: { g: '#8d929e' } },
  },
};

/** Where a work stands (the tile its foot is on). */
export interface WorkSite {
  id: string;
  x: number;
  y: number;
}

const SITES = new WeakMap<GameWorld, WorkSite[]>();

/**
 * The works' sites in a world (cached per world): the Brindle Waystone on the town road by the Mason's Yard, the Fen
 * Footing at the foot of the Sallowmere Stockade, outside its gate. Placement only looks (no RNG, nothing moves): the
 * nearest open ground to an anchor, off the roads, clear of the houses, the decor and the gather nodes.
 */
export function workSites(w: GameWorld): WorkSite[] {
  let out = SITES.get(w);
  if (out) return out;
  out = [];
  const used = new Set<number>();
  for (const d of w.decor) used.add(w.idx(d.x, d.y));
  for (const n of w.nodes) used.add(w.idx(Math.floor(n.x), Math.floor(n.y)));
  const nearRoad = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = w.tile(x + dx, y + dy);
        if (t === T.ROAD || t === T.BRIDGE) return true;
      }
    return false;
  };
  // a 2-wide footprint (the foot tile and the one beside it), and the row above it, kept clear
  const free = (x: number, y: number, wide: number) => {
    for (let dy = -1; dy <= 0; dy++)
      for (let dx = -wide; dx <= wide; dx++) {
        const tx = x + dx;
        const ty = y + dy;
        if (!w.walkable(tx, ty) || used.has(w.idx(tx, ty))) return false;
        const t = w.tile(tx, ty);
        if (t === T.ROAD || t === T.BRIDGE || t === T.FLOOR) return false;
        if (w.stations.some((s) => tx >= s.bx - 1 && tx <= s.bx + s.w && ty >= s.by - 1 && ty <= s.by + s.h + 1)) return false;
        if (w.inOutpost(tx, ty) || w.inCroft(tx, ty) || w.outpostAt(tx, ty)) return false;
      }
    return true;
  };
  const place = (id: string, ax: number, ay: number, wide: number, roadside: boolean) => {
    let best: WorkSite | null = null;
    let bestD = Infinity;
    for (let dy = -7; dy <= 7; dy++)
      for (let dx = -7; dx <= 7; dx++) {
        const x = ax + dx;
        const y = ay + dy;
        const d = Math.hypot(dx, dy) + (roadside && !nearRoad(x, y) ? 3 : 0);
        if (d < 2 || d >= bestD || !free(x, y, wide)) continue;
        best = { id, x, y };
        bestD = d;
      }
    if (best) out!.push(best);
  };
  const yard = w.stations.find((s) => s.id === 'yard');
  if (yard) place('wk_brindle_way', yard.x, yard.y + 1, 0, true);
  const o = w.outpost;
  if (o) place('wk_fen_footing', o.gx + 4, o.gy + 2, 1, false);
  // ML4: a work with a zone stands by the first thing it works on there (any region): a node of its kind, or a warren
  for (const def of worksIn(w)) {
    if (def.zone === undefined || !WORK_LOOKS[def.id]) continue;
    const at = def.kind === 'regrow' ? w.nodes.find((n) => n.def.skill === def.of && w.zoneAt(n.x, n.y) === def.zone) : w.warrens.find((r) => w.zoneAt(r.x, r.y) === def.zone);
    if (at) place(def.id, Math.floor(at.x), Math.floor(at.y), 1, false);
  }
  SITES.set(w, out);
  return out;
}
