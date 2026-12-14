/**
 * The Hollow Stair — endless instanced depths below the Greenwood.
 *
 * A floor is an alternate World-shaped map the Game swaps in while the player delves; the overworld (map, monsters,
 * loot) is stashed and keeps ticking in the background (see delveTick). Delve state is runtime-only: a save made
 * inside puts the player back at the entrance on load (`player.inDelve`). Only `player.deepest` / `player.checkpoint` / `agent.deepest`
 * are persisted.
 */
import { RNG } from '../core/rng';
import { clamp, dist } from '../core/util';
import { MONSTERS, monsterStats, type MonsterDef } from '../data/monsters';
import { randomDrop } from './loot';
import { rollSpecialDrop } from './sets';
import { maybeElite } from './elites';
import type { Fx, Floater, Game, GroundLoot, Monster, Projectile } from './game';
import type { AgentState } from './state';
import { MAP_H, MAP_W, TOWN_R, TOWN_X, TOWN_Y, World } from './world';

export const DELVE_NAME = 'the Hollow Stair';
/** Tile ids used only on delve floors (overworld tiles stop at 13). */
export const DT_FLOOR = 14;
export const DT_WALL = 15;
export const DT_ROCK = 16;
/** Floor region inside the 200x200 grid (kept away from the town box so nothing treats it as town). */
const OX = 20;
const OY = 20;
const FW = 60;
const FH = 60;

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface DelveFloor {
  depth: number;
  seed: number;
  world: World;
  rooms: Room[];
  /** Tile coords. */
  start: [number, number];
  stairs: [number, number];
  chest: [number, number];
  /** Index of the room that holds the stairs and warden. */
  wardenRoom: number;
  /** The band's biome + modifier (same for every run). */
  biome: Biome;
}

export interface DelveRun {
  depth: number;
  runSeed: number;
  floor: DelveFloor;
  wardenId: number;
  stairsOpen: boolean;
  chestOpened: boolean;
  /** The overworld, stashed while the player is below. */
  over: { world: World; monsters: Monster[]; loot: GroundLoot[]; projectiles: Projectile[]; floaters: Floater[]; fx: Fx[] };
}

type Interact = 'entrance' | 'up' | 'down' | 'chest';
const pending = new WeakMap<Game, Interact>();
const simClock = new WeakMap<Game, number>();
let nextId = 10_000_000;

/** Monster level on a floor: endless linear climb. */
export const depthLevel = (depth: number) => 2 + depth * 3;
/** Extra rarity bonus for loot found at this depth. */
export const depthRarity = (depth: number) => Math.min(2.5, 0.15 + depth * 0.07);
/** Item level of floor rewards. */
export const depthIlvl = (depth: number) => depthLevel(depth) + 2 + Math.floor(depth / 4);

// ------------------------------------------------------------------ biomes + modifiers (every 5 floors)
/** Floors per band; every band boundary (5, 10, 15...) is also a checkpoint. */
export const BAND = 5;
export type DelveModId = 'none' | 'bloodtithe' | 'hoard' | 'lightless' | 'mending' | 'quickened' | 'teeming' | 'omen';
export interface DelveMod {
  id: DelveModId;
  name: string;
  desc: string;
}
export const DELVE_MODS: Record<DelveModId, DelveMod> = {
  none: { id: 'none', name: '', desc: '' },
  bloodtithe: { id: 'bloodtithe', name: 'Bloodtithe', desc: 'Creatures strike 35% harder, but yield half again as much gold and experience.' },
  hoard: { id: 'hoard', name: 'Buried Hoard', desc: 'Each floor chest holds two extra treasures.' },
  lightless: { id: 'lightless', name: 'Lightless', desc: 'The dark presses close; your light reaches barely half as far. Loot is a little richer.' },
  mending: { id: 'mending', name: 'Knitting Flesh', desc: 'Wounded creatures knit back together over time.' },
  quickened: { id: 'quickened', name: 'Quickened', desc: 'Creatures move a third faster.' },
  teeming: { id: 'teeming', name: 'Teeming Halls', desc: 'More creatures haunt every hall, each worth a little more experience.' },
  omen: { id: 'omen', name: 'Wardens\' Omen', desc: 'Wardens are far tougher, and their spoils far finer.' },
};
const MOD_ROLL: DelveModId[] = ['bloodtithe', 'hoard', 'lightless', 'mending', 'quickened', 'teeming', 'omen'];

export interface BiomeDef {
  id: string;
  name: string;
  /** Tile colours for the floor, walls and deep rock; plus the torch light (r,g,b). */
  floor: string;
  wall: string;
  rock: string;
  torch: string;
}
export const DELVE_BIOMES: BiomeDef[] = [
  { id: 'upper', name: 'Upper Stair', floor: '#3b3833', wall: '#24201d', rock: '#0b0a0a', torch: '255,150,60' },
  { id: 'glimmerroot', name: 'Glimmerroot Grotto', floor: '#2f3e3a', wall: '#1a2826', rock: '#060c0b', torch: '110,230,200' },
  { id: 'ashvault', name: 'Ashen Vaults', floor: '#463b38', wall: '#2a1f1d', rock: '#0e0808', torch: '255,110,70' },
  { id: 'saltbone', name: 'Saltbone Cisterns', floor: '#4a4c52', wall: '#2c3038', rock: '#08090c', torch: '190,210,255' },
  { id: 'emberwrit', name: 'Emberwrit Halls', floor: '#4b3a2a', wall: '#2e2116', rock: '#0d0804', torch: '255,180,70' },
  { id: 'mirefang', name: 'Mirefang Hollows', floor: '#38402c', wall: '#22281a', rock: '#080a05', torch: '190,240,110' },
  { id: 'frostlight', name: 'Frostlight Galleries', floor: '#3d4650', wall: '#232b35', rock: '#06080c', torch: '170,220,255' },
  { id: 'umbral', name: 'Umbral Ossuary', floor: '#3a3344', wall: '#221c2b', rock: '#08060c', torch: '200,140,255' },
];
export interface Biome {
  band: number;
  def: BiomeDef;
  mod: DelveMod;
}
/** Band index for a depth: 1-4 = 0 (the Upper Stair, no modifier), 5-9 = 1, 10-14 = 2... */
export const depthBand = (depth: number) => Math.max(0, Math.floor(depth / BAND));
/** Deterministic biome + modifier of a band (seeded by the band alone, so every run agrees). */
export function biomeFor(depth: number): Biome {
  const band = depthBand(depth);
  if (band === 0) return { band, def: DELVE_BIOMES[0], mod: DELVE_MODS.none };
  // never the same biome twice in a row
  let bi = 0;
  for (let b = 1; b <= band; b++) {
    const prev = bi;
    bi = biomeIndex(b);
    if (bi === prev) bi = 1 + (bi % (DELVE_BIOMES.length - 1));
  }
  const r = new RNG((Math.imul(band, 0x85ebca6b) ^ 0x2c1b3c6d) >>> 0);
  return { band, def: DELVE_BIOMES[bi], mod: DELVE_MODS[MOD_ROLL[Math.floor(r.next() * MOD_ROLL.length)]] };
}
function biomeIndex(band: number): number {
  const r = new RNG((Math.imul(band, 0x9e3779b1) ^ 0x51ed27) >>> 0);
  return 1 + Math.floor(r.next() * (DELVE_BIOMES.length - 1));
}
/** Display line, e.g. "Ashen Vaults · Bloodtithe". */
export const biomeLabel = (b: Biome) => (b.mod.id === 'none' ? b.def.name : `${b.def.name} · ${b.mod.name}`);
const palettes = new WeakMap<World, Record<number, string>>();
/** Tile colour overrides of a delve floor world (renderer). */
export const floorPalette = (w: World) => palettes.get(w);
const modRarity = (b: Biome) => (b.mod.id === 'lightless' ? 0.3 : b.mod.id === 'omen' ? 0.2 : 0);

// ------------------------------------------------------------------ checkpoints
/** Deepest checkpoint unlocked (a multiple of BAND, 0 = none). */
export const checkpointOf = (g: Game) => g.p.checkpoint ?? 0;
/** Depths the player may start a run at. */
export function startDepths(g: Game): number[] {
  const cp = checkpointOf(g);
  return cp >= BAND ? [1, cp] : [1];
}

// ------------------------------------------------------------------ entrance
const entranceCache = new WeakMap<World, [number, number]>();
/** Deterministic entrance tile just outside the town's east gate. */
export function delveEntrance(w: World): [number, number] {
  const c = entranceCache.get(w);
  if (c) return c;
  const cx = TOWN_X + TOWN_R + 6;
  const cy = TOWN_Y + 4;
  const open = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!w.walkable(x + dx, y + dy) || w.nodeAt.has(w.idx(x + dx, y + dy))) return false;
    return w.walkable(x, y + 2);
  };
  let best: [number, number] = [TOWN_X + TOWN_R + 2, TOWN_Y];
  outer: for (let r = 0; r < 20; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (open(cx + dx, cy + dy) && !w.inTown(cx + dx, cy + dy)) {
          best = [cx + dx, cy + dy];
          break outer;
        }
      }
  entranceCache.set(w, best);
  return best;
}

// ------------------------------------------------------------------ floor generation
/** Build one floor. Pure and deterministic for (depth, runSeed). */
export function generateFloor(depth: number, runSeed: number): DelveFloor {
  const seed = (Math.imul(runSeed ^ 0x5bd1e995, 31) + depth * 7919) >>> 0;
  const r = new RNG(seed);
  const N = MAP_W * MAP_H;
  const w = Object.create(World.prototype) as World;
  Object.assign(w, {
    seed,
    tiles: new Uint8Array(N).fill(DT_ROCK),
    solid: new Uint8Array(N),
    zone: new Uint8Array(N).fill(1),
    reach: new Uint8Array(N),
    nodes: [],
    spawners: [],
    stations: [],
    decor: [],
    nodeAt: new Map(),
    warrens: [],
    warrenAt: new Map(),
  });
  // instance overrides: only delve floor tiles are walkable; nothing down here is "town"
  w.walkable = (x: number, y: number) => w.inBounds(x, y) && w.tiles[w.idx(x, y)] === DT_FLOOR;
  w.inTown = () => false;
  const carve = (x: number, y: number) => {
    if (x > OX && y > OY && x < OX + FW - 1 && y < OY + FH - 1) w.tiles[w.idx(x, y)] = DT_FLOOR;
  };
  // rooms on a jittered 3x3 (or 4x3 deeper) cell grid
  const cols = depth >= 6 ? 4 : 3;
  const rows = 3;
  const cw = Math.floor(FW / cols);
  const ch = Math.floor(FH / rows);
  const rooms: Room[] = [];
  for (let gy = 0; gy < rows; gy++)
    for (let gx = 0; gx < cols; gx++) {
      if (rooms.length >= 4 && r.chance(0.22)) continue; // some cells stay solid rock
      const rw = r.int(6, Math.min(11, cw - 4));
      const rh = r.int(5, Math.min(10, ch - 4));
      const x = OX + gx * cw + r.int(2, cw - rw - 2);
      const y = OY + gy * ch + r.int(2, ch - rh - 2);
      rooms.push({ x, y, w: rw, h: rh });
    }
  for (const rm of rooms) for (let y = rm.y; y < rm.y + rm.h; y++) for (let x = rm.x; x < rm.x + rm.w; x++) carve(x, y);
  const center = (rm: Room): [number, number] => [rm.x + (rm.w >> 1), rm.y + (rm.h >> 1)];
  const corridor = (a: Room, b: Room) => {
    const [ax, ay] = center(a);
    const [bx, by] = center(b);
    const horizFirst = r.chance(0.5);
    const hx = (y: number, x0: number, x1: number) => {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) (carve(x, y), carve(x, y + 1));
    };
    const vy = (x: number, y0: number, y1: number) => {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1) + 1; y++) (carve(x, y), carve(x + 1, y));
    };
    if (horizFirst) (hx(ay, ax, bx), vy(bx, ay, by));
    else (vy(ax, ay, by), hx(by, ax, bx));
  };
  // a chain through every room (in a shuffled order) guarantees connectivity; a few extra links make loops
  const order = rooms.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = r.int(0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 1; i < order.length; i++) corridor(rooms[order[i - 1]], rooms[order[i]]);
  for (let k = 0; k < 2; k++) if (rooms.length > 3 && r.chance(0.6)) corridor(rooms[r.int(0, rooms.length - 1)], rooms[r.int(0, rooms.length - 1)]);
  // walls hug the carved floor; everything else is deep rock
  for (let y = OY - 1; y <= OY + FH; y++)
    for (let x = OX - 1; x <= OX + FW; x++) {
      if (!w.inBounds(x, y) || w.tiles[w.idx(x, y)] === DT_FLOOR) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if ((w.tile(x + dx, y + dy) as number) === DT_FLOOR) near = true;
      if (near) w.tiles[w.idx(x, y)] = DT_WALL;
    }
  // reachability + farthest room from the start by BFS distance
  const startRoom = order[0];
  const start = center(rooms[startRoom]);
  const distMap = bfs(w, start[0], start[1]);
  for (let i = 0; i < N; i++) if (distMap[i] >= 0) w.reach[i] = 1;
  const roomDist = rooms.map((rm) => distMap[w.idx(...center(rm))]);
  let wardenRoom = startRoom;
  for (let i = 0; i < rooms.length; i++) if (roomDist[i] > roomDist[wardenRoom]) wardenRoom = i;
  const others = rooms.map((_, i) => i).filter((i) => i !== startRoom && i !== wardenRoom);
  const chestRoom = others.length ? others[r.int(0, others.length - 1)] : wardenRoom;
  const sc = center(rooms[wardenRoom]);
  const stairs: [number, number] = [sc[0], sc[1]];
  const cr = rooms[chestRoom];
  const chest: [number, number] = chestRoom === wardenRoom ? [cr.x + 1, cr.y + 1] : [cr.x + 1 + r.int(0, cr.w - 3), cr.y + 1];
  // torches along the top wall of each room
  for (const rm of rooms) {
    const n = rm.w >= 9 ? 2 : 1;
    for (let k = 0; k < n; k++) w.decor.push({ x: rm.x + Math.round(((k + 1) * rm.w) / (n + 1)) - 0.5, y: rm.y - 0.6, kind: 'lamp' });
  }
  const biome = biomeFor(depth);
  palettes.set(w, { [DT_FLOOR]: biome.def.floor, [DT_WALL]: biome.def.wall, [DT_ROCK]: biome.def.rock });
  return { depth, seed, world: w, rooms, start, stairs, chest, wardenRoom, biome };
}

/** BFS step distance from a tile over walkable tiles (-1 = unreachable). */
export function bfs(w: World, sx: number, sy: number): Int32Array {
  const d = new Int32Array(MAP_W * MAP_H).fill(-1);
  const q = [w.idx(sx, sy)];
  d[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!w.walkable(nx, ny)) continue;
      const ni = w.idx(nx, ny);
      if (d[ni] >= 0) continue;
      d[ni] = d[i] + 1;
      q.push(ni);
    }
  }
  return d;
}

// ------------------------------------------------------------------ monsters
/** Monster pool for a depth: the deeper, the further-out the zone the creatures hail from. */
function poolFor(depth: number): MonsterDef[] {
  const z = clamp(1 + Math.floor((depth - 1) / 4), 1, 4);
  return MONSTERS.filter((m) => m.zone === z || m.zone === z - 1 || (z === 1 && m.zone === 2)).filter((m) => m.zone >= 1);
}

export function makeDelveMonster(def: MonsterDef, level: number, x: number, y: number, warden = false): Monster {
  const mul = warden ? { hpMul: def.hpMul * 4.5, dmgMul: def.dmgMul * 1.35 } : def;
  const st = monsterStats(level, mul);
  return {
    id: nextId++,
    // every delve creature hunts; clone so shared defs are never mutated
    def: { ...def, aggro: Math.max(def.aggro, warden ? 6 : 5) },
    name: warden ? `${def.name}, Warden of the Stair` : def.name,
    level,
    x: x + 0.5,
    y: y + 0.5,
    hp: st.hp,
    maxHp: st.hp,
    dmg: st.dmg,
    armor: st.armor,
    xp: Math.round(st.xp * (warden ? 5 : 1.25)),
    gold: Math.round(st.gold * (warden ? 6 : 1.3)),
    spawner: -1,
    target: null,
    atkTimer: 1.2,
    homeX: x + 0.5,
    homeY: y + 0.5,
    wanderAt: 0,
    wx: x + 0.5,
    wy: y + 0.5,
    boss: false,
    flash: 0,
    face: 1,
    contrib: new Map(),
    dead: false,
    size: (def.size ?? 1) * (warden ? 1.5 : 1),
    color: def.color,
    accent: warden ? '#c9a0ff' : def.accent,
  };
}

/** Populate a floor. Returns the monsters and the warden id. */
export function populateFloor(floor: DelveFloor, r: RNG): { monsters: Monster[]; wardenId: number } {
  const pool = poolFor(floor.depth);
  const lvl = depthLevel(floor.depth);
  const mod = floor.biome?.mod.id ?? 'none';
  const monsters: Monster[] = [];
  const startRoom = floor.rooms.findIndex((rm) => floor.start[0] >= rm.x && floor.start[0] < rm.x + rm.w && floor.start[1] >= rm.y && floor.start[1] < rm.y + rm.h);
  floor.rooms.forEach((rm, i) => {
    if (i === startRoom) return;
    const n = i === floor.wardenRoom ? 1 : r.int(2, 3 + Math.min(2, Math.floor(floor.depth / 5))) + (mod === 'teeming' ? 2 : 0);
    for (let k = 0; k < n; k++) {
      const x = rm.x + r.int(1, rm.w - 2);
      const y = rm.y + r.int(1, rm.h - 2);
      const m = makeDelveMonster(r.pick(pool), lvl + r.int(-1, 1), x, y);
      maybeElite(r, m);
      monsters.push(m);
    }
  });
  const [sx, sy] = floor.stairs;
  const warden = makeDelveMonster(pool[pool.length - 1], lvl + 2, sx, sy - 1, true);
  monsters.push(warden);
  for (const m of monsters) applyMod(m, mod, m === warden);
  return { monsters, wardenId: warden.id };
}

function applyMod(m: Monster, mod: DelveModId, warden: boolean) {
  if (mod === 'bloodtithe') {
    m.dmg *= 1.35;
    m.gold = Math.round(m.gold * 1.5);
    m.xp = Math.round(m.xp * 1.5);
  } else if (mod === 'quickened') m.def.speed *= 1.33;
  else if (mod === 'teeming') m.xp = Math.round(m.xp * 1.2);
  else if (mod === 'omen' && warden) {
    m.hp = m.maxHp = Math.round(m.maxHp * 1.6);
    m.xp = Math.round(m.xp * 1.5);
  }
}

// ------------------------------------------------------------------ run lifecycle
function setFloor(g: Game, run: DelveRun) {
  const f = run.floor;
  g.world = f.world;
  const pop = populateFloor(f, g.r);
  g.monsters = pop.monsters;
  run.wardenId = pop.wardenId;
  run.stairsOpen = false;
  run.chestOpened = false;
  g.loot = [];
  g.projectiles = [];
  g.floaters = [];
  g.fx = [];
  g.p.x = f.start[0] + 0.5;
  g.p.y = f.start[1] + 1.5;
  g.path = [];
  g.action = null;
  g.invuln = Math.max(g.invuln, 1.5);
  pending.delete(g);
}

function recordDepth(g: Game, depth: number) {
  if (depth % BAND === 0 && depth > checkpointOf(g)) {
    g.p.checkpoint = depth;
    g.system(`Checkpoint unlocked: you may now begin your descents at depth ${depth}.`, '#c9a0ff');
    g.toast(`Checkpoint: depth ${depth}`, '#c9a0ff');
  }
  const prev = g.p.deepest ?? 0;
  if (depth > prev) {
    g.p.deepest = depth;
    if (prev > 0) {
      g.system(`New personal record: you reached depth ${depth} of ${DELVE_NAME}.`, '#c9a0ff');
      g.toast(`New record: depth ${depth}`, '#c9a0ff');
    }
    g.emit('delve', depth);
  }
}

export function enterDelve(g: Game, depth = 1, runSeed = (g.r.next() * 2 ** 31) >>> 0): DelveRun {
  if (g.delve) return g.delve;
  const over = { world: g.world, monsters: g.monsters, loot: g.loot, projectiles: g.projectiles, floaters: g.floaters, fx: g.fx };
  for (const m of over.monsters) if (m.target === 'player') m.target = null;
  const run: DelveRun = { depth, runSeed, floor: generateFloor(depth, runSeed), wardenId: -1, stairsOpen: false, chestOpened: false, over };
  g.delve = run;
  g.p.inDelve = true;
  g.openStation = null;
  g.emit('station', null);
  setFloor(g, run);
  g.system(`You descend into ${DELVE_NAME}. Depth ${depth}. Slay the warden to open the way down.`, '#c9a0ff');
  announceBiome(g, run.floor.biome);
  recordDepth(g, depth);
  g.emit('sfx', 'rift');
  return run;
}

/** Player-facing entry: begin at depth 1 or at an unlocked checkpoint (anything else falls back to depth 1). */
export function beginDelve(g: Game, depth: number): DelveRun {
  return enterDelve(g, startDepths(g).includes(depth) ? depth : 1);
}

export function descend(g: Game): boolean {
  const run = g.delve;
  if (!run || !run.stairsOpen) return false;
  run.depth++;
  const prevBand = run.floor.biome.band;
  run.floor = generateFloor(run.depth, run.runSeed);
  setFloor(g, run);
  g.system(`Depth ${run.depth}. The air grows colder.`, '#c9a0ff');
  if (run.floor.biome.band !== prevBand) announceBiome(g, run.floor.biome);
  recordDepth(g, run.depth);
  return true;
}

function announceBiome(g: Game, b: Biome) {
  if (b.band === 0) return;
  g.system(`You enter the ${b.def.name}. ${b.mod.name}: ${b.mod.desc}`, '#c9a0ff');
  g.toast(biomeLabel(b), '#c9a0ff');
}

export function leaveDelve(g: Game, reason: 'stairs' | 'death' = 'stairs') {
  const run = g.delve;
  if (!run) return;
  g.delve = null;
  g.world = run.over.world;
  g.monsters = run.over.monsters;
  g.loot = run.over.loot;
  g.projectiles = run.over.projectiles;
  g.floaters = run.over.floaters;
  g.fx = run.over.fx;
  const [ex, ey] = delveEntrance(g.world);
  g.p.x = ex + 0.5;
  g.p.y = ey + 1.5;
  g.path = [];
  g.action = null;
  delete g.p.inDelve;
  pending.delete(g);
  if (reason === 'stairs') g.system(`You climb back out of ${DELVE_NAME} (deepest this run: ${run.depth}).`, '#c9a0ff');
  g.emit('delve', 0);
}

/** On load: a save made below ground resumes at the entrance (delve state is runtime-only). */
export function restoreDelveSave(g: Game) {
  if (!g.p.inDelve) return;
  const [ex, ey] = delveEntrance(g.world);
  g.p.x = ex + 0.5;
  g.p.y = ey + 1.5;
  delete g.p.inDelve;
}

/** Hook from Game.killMonster while delving. */
export function onDelveKill(g: Game, m: Monster, credited: boolean) {
  const run = g.delve;
  if (!run || m.id !== run.wardenId) return;
  run.stairsOpen = true;
  g.system(`The warden of depth ${run.depth} falls. The stair below lies open.`, '#c9a0ff');
  g.toast('The way down is open', '#c9a0ff');
  if (credited) {
    const it = randomDrop(g.r, depthIlvl(run.depth), g.stats.magicFind, depthRarity(run.depth) + 0.5 + modRarity(run.floor.biome));
    g.dropLoot(m.x, m.y, { kind: 'item', item: it }, 0);
    const sp = rollSpecialDrop(g.r, depthIlvl(run.depth), 'warden', g.stats.magicFind);
    if (sp) g.dropLoot(m.x + 0.4, m.y + 0.4, { kind: 'item', item: sp }, 0);
  }
}

export function openChest(g: Game) {
  const run = g.delve;
  if (!run || run.chestOpened) return;
  run.chestOpened = true;
  const [cx, cy] = run.floor.chest;
  const n = Math.min(5, 2 + Math.floor(run.depth / 5)) + (run.floor.biome.mod.id === 'hoard' ? 2 : 0);
  for (let i = 0; i < n; i++) {
    const it = randomDrop(g.r, depthIlvl(run.depth), g.stats.magicFind, depthRarity(run.depth) + modRarity(run.floor.biome));
    g.dropLoot(cx + 0.5 + g.r.range(-0.8, 0.8), cy + 1.2 + g.r.range(-0.3, 0.5), { kind: 'item', item: it }, 0);
  }
  const sp = rollSpecialDrop(g.r, depthIlvl(run.depth), 'chest', g.stats.magicFind);
  if (sp) g.dropLoot(cx + 0.5, cy + 1.6, { kind: 'item', item: sp }, 0);
  g.dropLoot(cx + 0.5, cy + 1.3, null, Math.round(depthLevel(run.depth) * 4 * g.r.range(0.8, 1.3)));
  g.addFx('death', cx + 0.5, cy + 0.5);
  g.emit('sfx', 'loot', 2);
}

// ------------------------------------------------------------------ input + tick
function interactAt(g: Game, wx: number, wy: number): { kind: Interact; x: number; y: number } | null {
  const near = (x: number, y: number) => Math.abs(wx - (x + 0.5)) < 1 && wy > y - 1.2 && wy < y + 1.2;
  const run = g.delve;
  if (!run) {
    const [ex, ey] = delveEntrance(g.world);
    return near(ex, ey) ? { kind: 'entrance', x: ex, y: ey } : null;
  }
  const f = run.floor;
  if (near(f.start[0], f.start[1])) return { kind: 'up', x: f.start[0], y: f.start[1] };
  if (near(f.stairs[0], f.stairs[1])) return { kind: 'down', x: f.stairs[0], y: f.stairs[1] };
  if (!run.chestOpened && near(f.chest[0], f.chest[1])) return { kind: 'chest', x: f.chest[0], y: f.chest[1] };
  return null;
}

/** Hook from Game.clickWorld. Returns true when the click was consumed. */
export function delveClick(g: Game, wx: number, wy: number): boolean {
  pending.delete(g);
  const hit = interactAt(g, wx, wy);
  if (!hit) return false;
  if (hit.kind === 'down' && !g.delve!.stairsOpen) {
    g.toast('Sealed. Slay the warden of this depth first.', '#cccccc');
    return true;
  }
  pending.set(g, hit.kind);
  g.action = null;
  // stand on the tile just below the structure
  if (!g.walkTo(hit.x, hit.y + 1)) g.walkTo(hit.x, hit.y);
  return true;
}

/** Where an interaction is anchored (tile). */
function anchor(g: Game, k: Interact): [number, number] {
  if (k === 'entrance') return delveEntrance(g.world);
  const f = g.delve!.floor;
  return k === 'up' ? f.start : k === 'down' ? f.stairs : f.chest;
}

/** Hook from Game.update while delving: interactions, then the overworld keeps living in the background. */
export function delveTick(g: Game, dt: number) {
  const k = pending.get(g);
  if (k && !g.path.length) {
    const [ax, ay] = anchor(g, k);
    if (dist(g.p.x, g.p.y, ax + 0.5, ay + 0.5) < 2) {
      pending.delete(g);
      if (k === 'entrance') {
        // with a checkpoint unlocked the UI asks where to begin; headless (no listener) starts at depth 1
        if (startDepths(g).length > 1 && g.hasListener('delveChoice')) g.emit('delveChoice', startDepths(g));
        else enterDelve(g);
      }
      else if (k === 'up') leaveDelve(g);
      else if (k === 'down') descend(g);
      else openChest(g);
    } else pending.delete(g);
  }
  const run = g.delve;
  if (!run) return;
  if (run.floor.biome.mod.id === 'mending')
    for (const m of g.monsters) if (!m.dead && m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.03 * dt);
  // swap the overworld in for its upkeep; the player "stands" at the entrance, untouchable
  const below = { world: g.world, monsters: g.monsters, loot: g.loot, projectiles: g.projectiles, floaters: g.floaters, fx: g.fx };
  const px = g.p.x;
  const py = g.p.y;
  const inv = g.invuln;
  const [ex, ey] = delveEntrance(run.over.world);
  Object.assign(g, run.over);
  g.p.x = ex + 0.5;
  g.p.y = ey + 0.5;
  g.invuln = 1;
  try {
    g.updateMonsters(dt);
    g.worldTick(dt);
    g.monsters = g.monsters.filter((m) => !m.dead);
    g.loot = g.loot.filter((l) => (l.entry || l.gold > 0) && l.expires > g.now);
    run.over = { world: g.world, monsters: g.monsters, loot: g.loot, projectiles: [], floaters: [], fx: [] };
  } finally {
    Object.assign(g, below);
    g.p.x = px;
    g.p.y = py;
    g.invuln = inv;
  }
}

/**
 * Run `fn` with the overworld swapped in (and the player "standing" at the entrance), e.g. an offline catch-up that
 * happens while the player is below: the sim must place agents and clear targets on the real map.
 */
export function withOverworld<T>(g: Game, fn: () => T): T {
  const run = g.delve;
  if (!run) return fn();
  const below = { world: g.world, monsters: g.monsters, loot: g.loot, projectiles: g.projectiles, floaters: g.floaters, fx: g.fx };
  const px = g.p.x;
  const py = g.p.y;
  const [ex, ey] = delveEntrance(run.over.world);
  Object.assign(g, run.over);
  g.delve = null;
  g.p.x = ex + 0.5;
  g.p.y = ey + 0.5;
  try {
    return fn();
  } finally {
    run.over = { world: g.world, monsters: g.monsters, loot: g.loot, projectiles: g.projectiles, floaters: g.floaters, fx: g.fx };
    Object.assign(g, below);
    g.delve = run;
    g.p.x = px;
    g.p.y = py;
  }
}

export function delveZoneLabel(g: Game): string {
  return g.delve ? `${DELVE_NAME[0].toUpperCase()}${DELVE_NAME.slice(1)} — depth ${g.delve.depth} · ${biomeLabel(g.delve.floor.biome)}` : '';
}

// ------------------------------------------------------------------ simulated delvers (abstract)
/** Survival chance of one floor for a given combat level (pure). */
export function floorSurvival(combatLevel: number, depth: number): number {
  return clamp(0.97 - (depthLevel(depth) - combatLevel) * 0.035, 0.05, 0.97);
}

/** Abstract delve for an agent: returns the depth reached and whether they died there. */
export function simulateDelve(r: RNG, combatLevel: number): { depth: number; died: boolean } {
  const goal = Math.max(1, Math.round(((combatLevel - 2) / 3) * r.range(0.7, 1.4)) + r.int(0, 2));
  let depth = 1;
  for (;;) {
    if (!r.chance(floorSurvival(combatLevel, depth))) return { depth, died: true };
    if (depth >= goal) return { depth, died: false };
    depth++;
  }
}

const DELVE_LINES_OK = [
  'back up from the Hollow Stair. depth {d}, legs are jelly',
  'made it to depth {d} below the east gate and walked out again',
  'depth {d} on the Stair. the warden there hits like a cart',
  'cleared to depth {d}. chest had nothing worth mentioning',
];
const DELVE_LINES_DIED = [
  'died on depth {d} of the Stair. again.',
  'warden on depth {d} flattened me. anyone want to go down together?',
  'depth {d} ate me alive. the torches lie, it is darker than it looks',
];
const DELVE_LINES_RECORD = ['new personal best on the Hollow Stair: depth {d}!', 'depth {d}! deepest I have ever been'];

/** Every minute or so an online adventurer may make an abstract run down the Stair. */
export function delveSimTick(g: Game, dt: number) {
  const t = (simClock.get(g) ?? 30) - dt;
  if (t > 0) return void simClock.set(g, t);
  simClock.set(g, g.r.range(50, 110));
  if (!g.r.chance(0.35)) return;
  const cands = g.s.agents.filter((a) => a.online && a.hp > 0 && g.sim.combatLevel(a) >= 8 && a.task.kind !== 'rift');
  if (!cands.length) return;
  agentDelve(g, g.r.pick(cands), g.r);
}

export function agentDelve(g: Game, a: AgentState, r: RNG): { depth: number; died: boolean } {
  const res = simulateDelve(r, g.sim.combatLevel(a));
  const prev = a.deepest ?? 0;
  const record = res.depth > prev;
  if (record) a.deepest = res.depth;
  if (res.died) a.deaths++;
  const lines = record && !res.died && prev > 0 ? DELVE_LINES_RECORD : res.died ? DELVE_LINES_DIED : DELVE_LINES_OK;
  g.say(a.name, r.pick(lines).replace('{d}', String(res.depth)), 'world');
  if (record && res.depth >= 5) g.sim.recordDeed(a, `Reached depth ${res.depth} of the Hollow Stair`);
  return res;
}
