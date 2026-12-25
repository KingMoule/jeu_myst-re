/**
 * The Hollow Stair — endless instanced depths below the Greenwood.
 *
 * A floor is an alternate World-shaped map the Game swaps in while the player delves; the overworld (map, monsters,
 * loot) is stashed and keeps ticking in the background (see delveTick). Delve state is runtime-only: a save made
 * inside puts the player back at the entrance on load (`player.inDelve`). Only `player.deepest` / `player.checkpoint` / `agent.deepest`
 * are persisted.
 */
import { agentSpoils, playerSpoils } from './bookdrops';
import { CUTTING_LINES, agentCuttings, agentRunSeed, usePacked } from './cuttings';
import type { GameWorld } from './worldlike';
import { RNG, hash2 } from '../core/rng';
import { cuttingChance, GLOOMROOT_DEPTH } from '../data/crops';
import { clamp, dist } from '../core/util';
import { MONSTERS, monsterStats, type MonsterDef } from '../data/monsters';
import { randomDrop } from './loot';
import { bookDepth } from './market';
import { rollSpecialDrop } from './sets';
import { maybeElite } from './elites';
import type { Fx, Floater, Game, GroundLoot, Monster, Projectile } from './game';
import type { AgentState } from './state';
import { isMe, type Actor } from './actor';
import { MAT } from '../data/items';
import { countMat, removeMat } from './inventory';
import { affinity, FRIEND, RIVAL } from './bonds';
import { RECIPES, type Recipe } from '../data/recipes';
import { levelForXp } from '../data/skills';
import { ROAD_DEPTH, SIGIL_ROAD, seenOnRoad } from './roundseen';
// TODO(R1.4): Hollow Stair floors are small solo Worlds (instanced, map2.md §4.3); the entrance moves with the capital stamp
import { MAP_H, MAP_W, TOWN_R, TOWN_X, TOWN_Y, World } from './world';
import { DELVE_HIDDEN } from '../data/places';
import { alliesJoin, alliesLeave, alliesOnWarden, alliesTick, inviteCandidates, invitedAllies, placeAllies, type DelveAlly } from './delveallies';
import { wholeMonster } from './monstershape';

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
  /** A sigil broken at the threshold: every floor of the run is its biome + modifier instead of the band's. */
  sigil?: SigilId;
  /** Dungeon 5.0: adventurers the player invited along (runtime only). */
  allies?: DelveAlly[];
  /** The overworld, stashed while the player is below. */
  over: { world: GameWorld; monsters: Monster[]; loot: GroundLoot[]; projectiles: Projectile[]; floaters: Floater[]; fx: Fx[] };
}

type Interact = 'entrance' | 'up' | 'down' | 'chest';
const pending = new WeakMap<Actor, Interact>();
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
/** How far the player's own light reaches below ground (tiles): what is drawn (render/delve.ts) and what is heard (audio/field.ts). */
export const delveLight = (mod?: DelveModId): number => (mod === 'lightless' ? 4.2 : 7.5);
export type DelveModId = 'none' | 'bloodtithe' | 'hoard' | 'lightless' | 'mending' | 'quickened' | 'teeming' | 'omen' | 'hoarddark' | 'wrathward' | 'gildtithe';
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
  // sigil-only modifiers (never rolled for a band)
  hoarddark: { id: 'hoarddark', name: 'Hoarded Dark', desc: 'Creatures are a quarter hardier, but every chest holds two extra treasures and all loot is richer.' },
  wrathward: { id: 'wrathward', name: 'Wrathful Wardens', desc: 'Wardens are far fiercer, but each sheds extra splinters and an extra treasure.' },
  gildtithe: { id: 'gildtithe', name: 'Gilded Tithe', desc: 'Creatures strike a fifth harder, but drop twice the gold, and chests spill over with coin.' },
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
const palettes = new WeakMap<GameWorld, Record<number, string>>();
/** Tile colour overrides of a delve floor world (renderer). */
export const floorPalette = (w: GameWorld) => palettes.get(w);
const modRarity = (b: Biome) => (b.mod.id === 'lightless' ? 0.3 : b.mod.id === 'omen' ? 0.2 : b.mod.id === 'hoarddark' ? 0.25 : b.mod.id === 'wrathward' ? 0.15 : 0);

// ------------------------------------------------------------------ sigils (keys to a stranger descent)
export type SigilId = 'sigil_gloam' | 'sigil_thorn' | 'sigil_gilt';
export interface SigilDef {
  id: SigilId;
  biome: BiomeDef;
  mod: DelveModId;
  /** Per-floor survival penalty for simulated delvers. */
  risk: number;
}
/** Strongest first. Each sigil opens its own biome, found nowhere else on the Stair. */
export const SIGILS: SigilDef[] = [
  { id: 'sigil_gilt', mod: 'gildtithe', risk: 0.03, biome: { id: 'gildsepulchre', name: 'Gilded Sepulchre', floor: '#4a4230', wall: '#2e2818', rock: '#0c0a04', torch: '255,215,110' } },
  { id: 'sigil_thorn', mod: 'wrathward', risk: 0.04, biome: { id: 'thornwake', name: 'Thornwake Barrow', floor: '#3e2f2f', wall: '#261a1a', rock: '#0a0505', torch: '255,90,90' } },
  { id: 'sigil_gloam', mod: 'hoarddark', risk: 0.025, biome: { id: 'gloamwell', name: 'Gloamwell Deeps', floor: '#2a2f3e', wall: '#171b28', rock: '#05060a', torch: '120,140,255' } },
];
export const SIGIL: Record<SigilId, SigilDef> = Object.fromEntries(SIGILS.map((d) => [d.id, d])) as Record<SigilId, SigilDef>;
export const isSigil = (id: string | undefined): id is SigilId => !!id && id in SIGIL;
/** The biome of a sigiled floor: the sigil's own, whatever the band. */
export function sigilBiome(depth: number, sigil: SigilId): Biome {
  const d = SIGIL[sigil];
  return { band: depthBand(depth), def: d.biome, mod: DELVE_MODS[d.mod] };
}
/** Sigils in the player's bags (strongest first). */
export function ownedSigils(g: Game): { id: SigilId; qty: number }[] {
  return SIGILS.map((d) => ({ id: d.id, qty: countMat(g.p.inv, d.id) })).filter((x) => x.qty > 0);
}
/** Splinters a slain warden sheds. */
export const wardenShards = (depth: number, mod: DelveModId) => 1 + (depth >= 10 ? 1 : 0) + (mod === 'wrathward' ? 2 : 0);

// ------------------------------------------------------------------ checkpoints
/** Deepest checkpoint unlocked (a multiple of BAND, 0 = none). */
export const checkpointOf = (g: Game) => g.p.checkpoint ?? 0;
/** Depths the player may start a run at. */
export function startDepths(g: Game): number[] {
  const cp = checkpointOf(g);
  return cp >= BAND ? [1, cp] : [1];
}

// ------------------------------------------------------------------ entrance
const entranceCache = new WeakMap<GameWorld, [number, number]>();
/** Deterministic entrance tile just outside the town's east gate (a chunked realm: in its pocket, map2 R1.9). */
export function delveEntrance(w: GameWorld): [number, number] {
  const c = entranceCache.get(w);
  if (c) return c;
  if (w.delveAt) {
    const at: [number, number] = [w.delveAt[0], w.delveAt[1]];
    entranceCache.set(w, at);
    return at;
  }
  const cx = TOWN_X + TOWN_R + 6;
  const cy = TOWN_Y + 4;
  const open = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!w.walkable(x + dx, y + dy) || w.nodeOn(x + dx, y + dy)) return false;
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
export function generateFloor(depth: number, runSeed: number, sigil?: SigilId): DelveFloor {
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
    hidden: [],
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
  const biome = sigil && SIGIL[sigil] ? sigilBiome(depth, sigil) : biomeFor(depth);
  palettes.set(w, { [DT_FLOOR]: biome.def.floor, [DT_WALL]: biome.def.wall, [DT_ROCK]: biome.def.rock });
  // Quests Q9: the hidden things of this depth (R5's loose flagstone), placed last and with no rng
  for (const def of DELVE_HIDDEN) {
    if (def.depth !== depth) continue;
    const spot = delveHiddenSpot(w, rooms, start, stairs, chest, wardenRoom, distMap);
    if (spot) w.hidden.push({ id: def.id, x: spot[0], y: spot[1] });
  }
  return { depth, seed, world: w, rooms, start, stairs, chest, wardenRoom, biome };
}

/**
 * Quests Q9: where a hidden thing lies on a floor (no rng: the floor's own layout decides). In its quietest room: of
 * the rooms that hold neither the way in, the warden's stair nor the chest, the farthest walk from the way in (the
 * lowest index on a tie; failing those, any room but the start, then any), in the first open inner corner (bottom
 * right, bottom left, top right, top left), never on or beside the stairs or the chest. Null: nowhere fits.
 */
export function delveHiddenSpot(
  w: World,
  rooms: readonly Room[],
  start: readonly [number, number],
  stairs: readonly [number, number],
  chest: readonly [number, number],
  wardenRoom: number,
  distMap: Int32Array,
): [number, number] | null {
  const holds = (rm: Room, p: readonly [number, number]) => p[0] >= rm.x && p[0] < rm.x + rm.w && p[1] >= rm.y && p[1] < rm.y + rm.h;
  const far = (i: number) => distMap[w.idx(rooms[i].x + (rooms[i].w >> 1), rooms[i].y + (rooms[i].h >> 1))];
  const all = rooms.map((_, i) => i);
  const quiet = all.filter((i) => i !== wardenRoom && !holds(rooms[i], start) && !holds(rooms[i], chest) && !holds(rooms[i], stairs));
  const pool = quiet.length ? quiet : all.filter((i) => !holds(rooms[i], start)).length ? all.filter((i) => !holds(rooms[i], start)) : all;
  const order = [...pool].sort((a, b) => far(b) - far(a) || a - b);
  const clear = (x: number, y: number) =>
    w.walkable(x, y) && w.reach[w.idx(x, y)] === 1 && [start, stairs, chest].every((p) => Math.abs(p[0] - x) > 1 || Math.abs(p[1] - y) > 1);
  for (const i of order) {
    const rm = rooms[i];
    const corners: [number, number][] = [
      [rm.x + rm.w - 2, rm.y + rm.h - 2],
      [rm.x + 1, rm.y + rm.h - 2],
      [rm.x + rm.w - 2, rm.y + 1],
      [rm.x + 1, rm.y + 1],
    ];
    for (const [x, y] of corners) if (clear(x, y)) return [x, y];
    for (let y = rm.y + 1; y < rm.y + rm.h - 1; y++) for (let x = rm.x + 1; x < rm.x + rm.w - 1; x++) if (clear(x, y)) return [x, y];
  }
  return null;
}

/** BFS step distance from a tile over walkable tiles (-1 = unreachable). */
export function bfs(w: GameWorld, sx: number, sy: number): Int32Array {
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
/** The overworld zone a depth's creatures hail from (1 at the top, 4 from depth 13 down). */
const zoneForDepth = (depth: number) => clamp(1 + Math.floor((depth - 1) / 4), 1, 4);

/** Monster pool for a depth: the deeper, the further-out the zone the creatures hail from. Its last is the warden. */
function poolFor(depth: number): MonsterDef[] {
  const z = zoneForDepth(depth);
  // (the Greenwood's nesting kinds need open sky and ground: never below)
  return MONSTERS.filter((m) => m.zone === z || m.zone === z - 1 || (z === 1 && m.zone === 2)).filter((m) => m.zone >= 1 && !m.campOnly && !m.nests);
}

/**
 * Monsters 5.1: camp kinds that also prowl the Stair's rooms (MonsterDef.stair, e.g. the Fen Leaper), from the depths
 * of their zone and the one after; never on the first floors (depths 1-4) and never a warden.
 */
export function stairGuests(depth: number): MonsterDef[] {
  const z = zoneForDepth(depth);
  return MONSTERS.filter((m) => m.stair && m.campOnly && (m.zone === z || m.zone === z - 1) && z >= 2);
}

export function makeDelveMonster(def: MonsterDef, level: number, x: number, y: number, warden = false): Monster {
  const mul = warden ? { hpMul: def.hpMul * 4.5, dmgMul: def.dmgMul * 1.35 } : def;
  const st = monsterStats(level, mul);
  return wholeMonster({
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
  });
}

/** Populate a floor. Returns the monsters and the warden id. */
export function populateFloor(floor: DelveFloor, r: RNG): { monsters: Monster[]; wardenId: number } {
  const pool = poolFor(floor.depth);
  const rooms = [...pool, ...stairGuests(floor.depth)];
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
      const m = makeDelveMonster(r.pick(rooms), lvl + r.int(-1, 1), x, y);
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
  } else if (mod === 'hoarddark') m.hp = m.maxHp = Math.round(m.maxHp * 1.25);
  else if (mod === 'wrathward' && warden) {
    m.hp = m.maxHp = Math.round(m.maxHp * 1.8);
    m.dmg *= 1.25;
    m.xp = Math.round(m.xp * 1.5);
  } else if (mod === 'gildtithe') {
    m.dmg *= 1.2;
    m.gold = Math.round(m.gold * 2);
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
  pending.delete(g.actor);
  placeAllies(g);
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
  if (g.delve) g.act('delve', g.delve.floor.biome.def.id, 1, String(depth));
}

export function enterDelve(g: Game, depth = 1, runSeed = (g.r.next() * 2 ** 31) >>> 0, sigil?: SigilId): DelveRun {
  if (g.delve) return g.delve;
  const over = { world: g.world, monsters: g.monsters, loot: g.loot, projectiles: g.projectiles, floaters: g.floaters, fx: g.fx };
  for (const m of over.monsters) if (isMe(g, m.target)) m.target = null;
  const run: DelveRun = { depth, runSeed, floor: generateFloor(depth, runSeed, sigil), wardenId: -1, stairsOpen: false, chestOpened: false, over };
  if (sigil) run.sigil = sigil;
  g.delve = run;
  g.p.inDelve = true;
  g.openStation = null;
  g.emit('station', null);
  setFloor(g, run);
  if (sigil) g.system(`You break the ${MAT[sigil].name} at the threshold. The stair bends somewhere it should not go.`, MAT[sigil].color);
  g.system(`You descend into ${DELVE_NAME}. Depth ${depth}. Slay the warden to open the way down.`, '#c9a0ff');
  alliesJoin(g, run);
  announceBiome(g, run.floor.biome);
  recordDepth(g, depth);
  g.emit('sfx', 'rift');
  return run;
}

/**
 * Player-facing entry: begin at depth 1 or at an unlocked checkpoint (anything else falls back to depth 1). A sigil
 * from the bags is spent at the threshold and bends the whole run into its biome; without one in the bags it is ignored.
 */
export function beginDelve(g: Game, depth: number, sigil?: string): DelveRun {
  if (g.delve) return g.delve;
  const use = isSigil(sigil) && removeMat(g.p.inv, sigil, 1) ? sigil : undefined;
  if (use) g.emit('inv');
  return enterDelve(g, startDepths(g).includes(depth) ? depth : 1, undefined, use);
}

export function descend(g: Game): boolean {
  const run = g.delve;
  if (!run || !run.stairsOpen) return false;
  run.depth++;
  const prevBand = run.floor.biome.band;
  run.floor = generateFloor(run.depth, run.runSeed, run.sigil);
  setFloor(g, run);
  g.system(`Depth ${run.depth}. The air grows colder.`, '#c9a0ff');
  if (run.floor.biome.band !== prevBand && !run.sigil) announceBiome(g, run.floor.biome);
  recordDepth(g, run.depth);
  return true;
}

function announceBiome(g: Game, b: Biome) {
  if (b.band === 0 && b.mod.id === 'none') return;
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
  pending.delete(g.actor);
  alliesLeave(g, run, reason);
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
  alliesOnWarden(g, run.depth);
  if (credited) {
    const it = randomDrop(g.r, depthIlvl(run.depth), g.stats.magicFind, depthRarity(run.depth) + 0.5 + modRarity(run.floor.biome));
    g.dropLoot(m.x, m.y, { kind: 'item', item: it }, 0);
    const sp = rollSpecialDrop(g.r, depthIlvl(run.depth), 'warden', g.stats.magicFind);
    if (sp) g.dropLoot(m.x + 0.4, m.y + 0.4, { kind: 'item', item: sp }, 0);
    const mod = run.floor.biome.mod.id;
    g.dropLoot(m.x - 0.4, m.y + 0.3, { kind: 'mat', id: 'warden_shard', qty: wardenShards(run.depth, mod) }, 0);
    // ML3: a deep warden may let fall a cutting (hashed from the run and the floor: no rng drawn)
    const cut = cuttingDrop(run.runSeed, run.depth);
    if (cut) g.dropLoot(m.x + 0.4, m.y - 0.4, { kind: 'mat', id: cut, qty: 1 }, 0);
    playerSpoils(g, 'warden', m.x, m.y, run.depth);
    if (mod === 'wrathward') {
      const extra = randomDrop(g.r, depthIlvl(run.depth), g.stats.magicFind, depthRarity(run.depth) + 0.5 + modRarity(run.floor.biome));
      g.dropLoot(m.x - 0.4, m.y - 0.4, { kind: 'item', item: extra }, 0);
    }
  }
}

/**
 * ML3 Undercroft cuttings: the cutting a credited warden kill at `depth` lets fall in run `runSeed`, or null. A pure
 * hashed roll (no shared rng stream is drawn, so the realm's streams stay as they were): odds by cuttingChance, a
 * gloomroot cutting 40% of the time from GLOOMROOT_DEPTH down, an undercap spore cutting otherwise.
 */
export function cuttingDrop(runSeed: number, depth: number): string | null {
  const p = cuttingChance(depth);
  if (p <= 0 || hash2(runSeed | 0, depth, 0x3c071) >= p) return null;
  return depth >= GLOOMROOT_DEPTH && hash2(runSeed | 0, depth, 0x91f3) < 0.4 ? 'seed_gloomroot' : 'seed_undercap';
}

export function openChest(g: Game) {
  const run = g.delve;
  if (!run || run.chestOpened) return;
  run.chestOpened = true;
  const [cx, cy] = run.floor.chest;
  const cmod = run.floor.biome.mod.id;
  const n = Math.min(5, 2 + Math.floor(run.depth / 5)) + (cmod === 'hoard' || cmod === 'hoarddark' ? 2 : 0);
  for (let i = 0; i < n; i++) {
    const it = randomDrop(g.r, depthIlvl(run.depth), g.stats.magicFind, depthRarity(run.depth) + modRarity(run.floor.biome));
    g.dropLoot(cx + 0.5 + g.r.range(-0.8, 0.8), cy + 1.2 + g.r.range(-0.3, 0.5), { kind: 'item', item: it }, 0);
  }
  const sp = rollSpecialDrop(g.r, depthIlvl(run.depth), 'chest', g.stats.magicFind);
  if (sp) g.dropLoot(cx + 0.5, cy + 1.6, { kind: 'item', item: sp }, 0);
  g.dropLoot(cx + 0.5, cy + 1.3, null, Math.round(depthLevel(run.depth) * 4 * g.r.range(0.8, 1.3) * (cmod === 'gildtithe' ? 3 : 1)));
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

/** Whether a click at (wx, wy) would hit a delve door/stair/chest (no allocation: the renderer's hover asks every frame). */
export function delveInteractAt(g: Game, wx: number, wy: number): boolean {
  const run = g.delve;
  if (!run) return nearAt(wx, wy, delveEntrance(g.world));
  const f = run.floor;
  return nearAt(wx, wy, f.start) || nearAt(wx, wy, f.stairs) || (!run.chestOpened && nearAt(wx, wy, f.chest));
}
/** Whether world point (wx, wy) is close enough to a stair/chest tile `t` for a click there to act on it. */
export const nearAt = (wx: number, wy: number, t: readonly [number, number] | number[]) => Math.abs(wx - (t[0] + 0.5)) < 1 && wy > t[1] - 1.2 && wy < t[1] + 1.2;

/** Hook from Game.clickWorld. Returns true when the click was consumed. `named`: it was on a drop's name, no stair or chest. */
export function delveClick(g: Game, wx: number, wy: number, named = false): boolean {
  pending.delete(g.actor);
  if (named) return false;
  const hit = interactAt(g, wx, wy);
  if (!hit) return false;
  if (hit.kind === 'down' && !g.delve!.stairsOpen) {
    g.toast('Sealed. Slay the warden of this depth first.', '#cccccc');
    return true;
  }
  pending.set(g.actor, hit.kind);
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
  const k = pending.get(g.actor);
  if (k && !g.path.length) {
    const [ax, ay] = anchor(g, k);
    if (dist(g.p.x, g.p.y, ax + 0.5, ay + 0.5) < 2) {
      pending.delete(g.actor);
      if (k === 'entrance') {
        // with a checkpoint unlocked the UI asks where to begin, and it warns whoever is under the first floor's level;
        // headless (no listener) starts at depth 1
        if ((delveAdvice(g) || startDepths(g).length > 1 || ownedSigils(g).length || inviteCandidates(g).length || invitedAllies(g).length) && g.hasListener('delveChoice')) g.emit('delveChoice', startDepths(g));
        else enterDelve(g);
      }
      else if (k === 'up') leaveDelve(g);
      else if (k === 'down') descend(g);
      else openChest(g);
    } else pending.delete(g.actor);
  }
  const run = g.delve;
  if (!run) return;
  alliesTick(g, dt);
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

/**
 * Before they go down: what waits on the first floor (populateFloor's levels), for a player still under it; null from its level on.
 * (Measured, clearing the floor alone in seven common pieces: Combat 3 falls ten times in twelve, Combat 5 twice.)
 */
export function delveAdvice(g: Game): string | null {
  const beasts = depthLevel(1);
  if (g.level('combat') >= beasts) return null;
  return `On the first floor the beasts are about level ${beasts} and their warden level ${beasts + 2}; each floor below adds ${depthLevel(2) - beasts}. Below Combat ${beasts}, or without a full set of gear and some food, you will most likely fall. The stair back up stays open.`;
}

// ------------------------------------------------------------------ simulated delvers (abstract)
/** Survival chance of one floor for a given combat level (pure). */
export function floorSurvival(combatLevel: number, depth: number): number {
  return clamp(0.97 - (depthLevel(depth) - combatLevel) * 0.035, 0.05, 0.97);
}

/**
 * Abstract delve for an agent (or a party, at its combined strength): returns the depth reached and whether they died
 * there. `risk` lowers each floor's odds; `start` is the checkpoint they begin at (1 = the top of the Stair).
 */
export function simulateDelve(r: RNG, combatLevel: number, risk = 0, start = 1): { depth: number; died: boolean } {
  const goal = Math.max(1, Math.round(((combatLevel - 2) / 3) * r.range(0.7, 1.4)) + r.int(0, 2));
  let depth = Math.max(1, Math.floor(start) || 1);
  for (;;) {
    if (!r.chance(Math.max(0.05, floorSurvival(combatLevel, depth) - risk))) return { depth, died: true };
    if (depth >= goal) return { depth, died: false };
    depth++;
  }
}

// ------------------------------------------------------------------ Dungeon 4.0: checkpoints + delve parties (sim)
/** An adventurer's deepest checkpoint (from their depth record; damaged values count as none). */
export function agentCheckpoint(a: AgentState): number {
  const d = Number.isFinite(a.deepest) ? Math.max(0, a.deepest as number) : 0;
  return Math.floor(d / BAND) * BAND;
}
/** Safe start: the deepest unlocked checkpoint whose first floor still gives at least 80% odds, else depth 1 (pure). */
export function agentStartDepth(checkpoint: number, combatLevel: number, risk = 0): number {
  for (let d = Math.floor(checkpoint / BAND) * BAND; d >= BAND; d -= BAND) if (floorSurvival(combatLevel, d) - risk >= 0.8) return d;
  return 1;
}
/** Share of runs that go down as a party, and the largest party. */
export const DELVE_PARTY_CHANCE = 0.35;
export const DELVE_PARTY_MAX = 3;
/** Each companion adds this much to the party's effective combat level (strength in numbers). */
export const PARTY_LEVEL_BONUS = 3;
const PARTY_SPREAD = 12;

/**
 * Companions an adventurer asks along (0-2): friends and guildmates first, a stranger of similar strength only now and
 * then. Never someone in a rift, already in an overworld party, or out of their depth.
 */
export function pickDelveCompanions(g: Game, lead: AgentState, r: RNG): AgentState[] {
  const cl = g.sim.combatLevel(lead);
  const gd = g.sim.guilds?.guildOf(lead.id) ?? null;
  const scored: { b: AgentState; s: number; close: boolean }[] = [];
  // (R2.1: on the scale path a window of the online list, not the realm; solo, everyone as before)
  for (const b of g.sim.scaled ? g.sim.someOnline(64) : g.s.agents) {
    if (b === lead || !b.online || !(b.hp > 0) || b.task.kind === 'rift' || g.sim.parties?.partyOf(b.id)) continue;
    const bl = g.sim.combatLevel(b);
    if (bl < 8 || Math.abs(bl - cl) > PARTY_SPREAD) continue;
    const kin = !!gd && gd.members.includes(b.id);
    const bond = affinity(lead, b.id) + affinity(b, lead.id) * 0.5;
    if (bond <= RIVAL) continue;
    const close = kin || bond >= FRIEND;
    scored.push({ b, s: bond + (kin ? 30 : 0) + r.range(0, 10), close });
  }
  scored.sort((x, y) => y.s - x.s);
  const want = r.int(1, DELVE_PARTY_MAX - 1);
  const out: AgentState[] = [];
  for (const c of scored) {
    if (out.length >= want) break;
    if (c.close || r.chance(0.3)) out.push(c.b);
  }
  return out;
}

const DELVE_LINES_OK = [
  'depth {d} and back up on my own feet. ask me anything, but sit me down first',
  'came up from depth {d}. was the sky always that big',
  'depth {d}. I counted the steps down. I ran the steps up',
  'back up from the Hollow Stair. depth {d}, legs are jelly',
  'made it to depth {d} below the east gate and walked out again',
  'depth {d} on the Stair. the warden there hits like a cart',
  'cleared to depth {d}. chest had nothing worth mentioning',
  'depth {d} and out again. my shadow is still down there, I think',
  'up from depth {d}. somebody tell the baker I lived, and that I am hungry',
  'depth {d}. I would do it again. not today',
  'I have been down to depth {d} and all I brought up was this cough',
  'turned round at depth {d}. knowing when to turn round is most of it',
  'depth {d}, there and back. the warden sends no regards',
  'daylight! I had begun to think depth {d} was all there is',
  'the Hollow Stair, depth {d}. it is the climbing out that gets you',
];
const DELVE_LINES_DIED = [
  'depth {d}. there was a warden. there was a plan. there is no plan any more',
  'the Stair keeps what it catches. it caught me at depth {d}',
  'got as far as depth {d}. so did my lunch',
  'depth {d}, and a very long dark moment to think about it',
  'died on depth {d} of the Stair. again.',
  'warden on depth {d} flattened me. anyone want to go down together?',
  'depth {d} ate me alive. the torches lie, it is darker than it looks',
  'depth {d} of the Stair has my dignity. it can keep it',
  'I would like to speak to whoever built depth {d}',
  'fell at depth {d}. the floor is cold, in case anybody wondered',
  'depth {d}. I zigged. it did not',
  'woke up back here. last thing I saw was depth {d}',
  'so that is what depth {d} looks like from the floor',
  'the Stair won again. depth {d}, if anybody is counting',
  'everything was going so well until depth {d}',
];
const DELVE_LINES_RECORD = ['depth {d}! a whole new kind of dark for me', 'one deeper than ever: depth {d}. I touched the wall and ran', 'I have a new worst place in the world, and it is depth {d}. deepest yet', 'depth {d}. my old mark can go and sit down', 'depth {d}. further down than I have ever been, and I did not like it, and I am going back', 'never been to depth {d} before. have now', 'new personal best on the Hollow Stair: depth {d}!', 'depth {d}! deepest I have ever been'];
/** Sigil runs: {s} = sigil, {b} = its biome, {d} = depth, {r} = what they brought back. */
const SIGIL_LINES_OK = [
  'broke a {s} at the Stair. {b}, down to depth {d}. came back with {r}',
  'the {b} is real. depth {d}, and I walked out with {r}',
  'that {s} was worth every coin: depth {d} in the {b}, {r}',
  'one {s} gone, one look at the {b}. depth {d}, and {r} to show for it',
  'the {b}, depth {d}. strange place. it gave me {r}',
  'I went where a {s} goes: the {b}. depth {d} and {r}',
  'back from the {b} with {r}. depth {d}, and I kept my hat',
];
const SIGIL_LINES_DIED = [
  'wasted a {s}. the {b} had me on depth {d}',
  'the {b} is no joke. died on depth {d}, sigil and all',
  'the {b}, depth {d}. lovely place to be carried out of',
  'one {s}, one trip, one very short end at depth {d} in the {b}',
  'I broke a {s} and then the {b} broke me, on depth {d}',
  'do not ask about the {s}. do not ask about depth {d}',
];
/** Party runs: {p} = companions ("A and B"; {pc} = "A, B" before "and I"), {d} = depth, {r} = the split, {w} = where they went ("the Stair" or a sigil biome). */
const PARTY_LINES_OK = [
  'went down {w} with {p}. depth {d}, and we split {r}',
  '{pc} and I took {w} to depth {d}. fair split: {r}',
  'good run with {p}: depth {d} in {w}. {r} for the bags',
  '{pc} and I, depth {d} in {w}, all still talking to each other. {r}',
  'took {p} along for {w}. depth {d}, and {r} at the end of it',
  'depth {d} in {w}. {p} did the hard part. we came out with {r}',
  'nobody left behind: {pc} and I, {w}, depth {d}. {r} shared out',
];
const PARTY_LINES_DIED = [
  '{pc} and I all went down on depth {d} of {w}. at least we fell together',
  'wiped on depth {d} with {p}. {w} does not care how many of you there are',
  '{w}, depth {d}. {pc} and I had it. then we did not',
  'I blame nobody. depth {d} in {w}, and {p} fell beside me',
  '{pc} and I found the floor of depth {d} in {w}, all of us at once',
  'that was {w} at depth {d}. sorry {p}, my idea',
];
/** Suffix when a run began at a checkpoint: {c} = checkpoint depth. */
const CHECKPOINT_TAILS = [' (started from the depth {c} checkpoint)', ' (picked up at depth {c})'];

/** Every minute or so an online adventurer may make an abstract run down the Stair, sometimes with company. */
export function delveSimTick(g: Game, dt: number) {
  const t = (simClock.get(g) ?? 30) - dt;
  if (t > 0) return void simClock.set(g, t);
  simClock.set(g, g.r.range(50, 110));
  if (!g.r.chance(0.35)) return;
  const cands = g.s.agents.filter((a) => a.online && a.hp > 0 && g.sim.combatLevel(a) >= 8 && a.task.kind !== 'rift');
  if (!cands.length) return;
  const lead = g.r.pick(cands);
  agentDelve(g, lead, g.r, g.r.chance(DELVE_PARTY_CHANCE) ? pickDelveCompanions(g, lead, g.r) : []);
}

/** Offline catch-up: an online adventurer may make a run during a coarse step of `step` seconds (about the live rate). */
export function delveCoarse(g: Game, a: AgentState, r: RNG, step: number) {
  if (g.sim.combatLevel(a) < 8 || !r.chance(Math.min(0.4, step / 9000))) return;
  // a party run counts for everyone in it, so the leader's odds are spread over the companions' turns too
  agentDelve(g, a, r, r.chance(DELVE_PARTY_CHANCE * 0.6) ? pickDelveCompanions(g, a, r) : []);
}

/**
 * The sigils an adventurer of this level and purse keeps for their next descents (fighters only): a favourite among
 * those they can afford (stable per adventurer), plus a cheap Gloam Sigil on the side when the market undervalues it.
 */
export function agentSigilWants(a: AgentState, cl: number): SigilId[] {
  const ok = SIGILS.filter((d) => (d.id === 'sigil_gilt' ? cl >= 40 && a.gold > 2200 : d.id === 'sigil_thorn' ? cl >= 28 && a.gold > 1200 : cl >= 14 && a.gold > 500));
  if (!ok.length) return [];
  let h = 0;
  for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) >>> 0;
  let fav = ok[h % ok.length].id;
  // Dungeon 5.0: a sigil selling far over its worth is passed over unless the purse is deep (demand bends with price);
  // the delver settles for a gloam sigil instead when that one is still sane
  if (sigilDear(a, fav)) {
    if (fav === 'sigil_gloam' || !ok.some((d) => d.id === 'sigil_gloam') || sigilDear(a, 'sigil_gloam')) return [];
    fav = 'sigil_gloam';
  }
  const cheap = (a.beliefs.sigil_gloam ?? MAT.sigil_gloam.baseValue) < MAT.sigil_gloam.baseValue * 0.75;
  const out: SigilId[] = fav !== 'sigil_gloam' && cheap ? [fav, 'sigil_gloam'] : [fav];
  // bargain hunters: a rarer sigil they qualify for goes in the bag too when it sells far under its worth
  for (const d of ok) {
    if (d.id === 'sigil_gloam' || out.includes(d.id)) continue;
    if ((a.beliefs[d.id] ?? MAT[d.id].baseValue) < MAT[d.id].baseValue * SIGIL_BARGAIN) out.push(d.id);
  }
  return out;
}

/** Over this multiple of its worth a sigil is "dear": only a purse this many times its price still buys it. */
export const SIGIL_DEAR = 1.8;
const DEAR_PURSE = 5;
export const SIGIL_CEIL = 2.2;
/** Under this multiple of its worth a rarer sigil is a bargain worth hoarding. */
export const SIGIL_BARGAIN = 0.7;
export function sigilDear(a: AgentState, id: SigilId): boolean {
  const b = a.beliefs[id] ?? MAT[id].baseValue;
  // nobody pays more than this multiple, however deep the purse
  return Number.isFinite(b) && b > MAT[id].baseValue * SIGIL_DEAR && (a.gold < b * DEAR_PURSE || b > MAT[id].baseValue * SIGIL_CEIL);
}

export interface AgentDelveResult {
  depth: number;
  died: boolean;
  sigil?: SigilId;
  /** Splinters / gold brought back (party runs: the whole haul, before the split). */
  shards: number;
  gold: number;
  item?: string;
  /** ML3: the cuttings brought back (material ids). */
  cuttings?: string[];
  /** Depth the run began at (a checkpoint, or 1). */
  start: number;
  /** Everyone on the run, leader first. */
  party: string[];
}

const joinNames = (n: string[]) => (n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);

/**
 * One abstract run down the Stair. With `companions` it is a party run: the strongest sigil any member carries is
 * broken, the party delves at its combined strength from the shallowest checkpoint they all hold, shares the risk
 * (a fall takes everyone) and splits the haul (more wardens are searched, so a party brings back a little more).
 */
export function agentDelve(g: Game, a: AgentState, r: RNG, companions: AgentState[] = []): AgentDelveResult {
  const party = [a, ...companions.filter((b, i) => b !== a && companions.indexOf(b) === i)].slice(0, DELVE_PARTY_MAX);
  const n = party.length;
  const levels = party.map((m) => g.sim.combatLevel(m));
  const cl = n === 1 ? levels[0] : Math.round(levels.reduce((s, l) => s + l, 0) / n) + PARTY_LEVEL_BONUS * (n - 1);
  // a sigil in a bag is spent on the run (strongest first; the leader's own before a companion's)
  let sd: SigilDef | undefined;
  for (const d of SIGILS) {
    const owner = party.find((m) => (m.bag[d.id] ?? 0) > 0);
    if (!owner) continue;
    sd = d;
    owner.bag[d.id]--;
    if (owner.bag[d.id] <= 0) delete owner.bag[d.id];
    break;
  }
  let risk = sd?.risk ?? 0;
  const start = agentStartDepth(Math.min(...party.map(agentCheckpoint)), cl, risk);
  // ML3: a tonic and a stew packed for the deep floors are used up here, and make each floor a little safer
  risk -= usePacked(party, start, cl);
  const res = simulateDelve(r, cl, risk, start);
  const out: AgentDelveResult = { ...res, shards: 0, gold: 0, start, party: party.map((m) => m.id) };
  const prevs = party.map((m) => m.deepest ?? 0);
  // every warden they felled may leave a splinter behind; a party searches more thoroughly
  const wardens = res.died ? res.depth - 1 : res.depth;
  const mod = sd?.mod ?? 'none';
  const find = Math.min(0.4, 0.18 * (1 + 0.5 * (n - 1)));
  for (let d = start; d <= wardens; d++) if (r.chance(find)) out.shards += 1 + (d >= 10 ? 1 : 0);
  // ML3: deep wardens leave them cuttings too (hashed, no rng drawn), dealt round the party
  const cuttings = (out.cuttings = agentCuttings(agentRunSeed(g, a), start, wardens));
  for (let i = 0; i < cuttings.length; i++) {
    const bag = party[i % n].bag;
    bag[cuttings[i]] = (bag[cuttings[i]] ?? 0) + 1;
  }
  let itemFor: AgentState | undefined;
  let item: ReturnType<typeof randomDrop> | undefined;
  if (sd) {
    out.sigil = sd.id;
    if (mod === 'wrathward') out.shards += Math.max(0, wardens - start + 1);
    if (mod === 'gildtithe') for (let d = start; d <= wardens; d++) out.gold += depthLevel(d) * 3 * (1 + 0.4 * (n - 1));
    if (mod === 'hoarddark' && wardens >= start) {
      item = randomDrop(r, depthIlvl(wardens), 0, depthRarity(wardens) + 0.25);
      itemFor = n === 1 ? a : r.pick(party);
      out.item = item.name;
    }
  }
  // the split: splinters dealt round the table, gold shared evenly (the leader keeps the odd coin)
  const shardsOf = party.map(() => 0);
  for (let i = 0, k = n === 1 ? 0 : r.int(0, n - 1); i < out.shards; i++, k = (k + 1) % n) shardsOf[k]++;
  out.gold = Math.max(0, Math.round(out.gold));
  const each = Math.floor(out.gold / n);
  party.forEach((m, i) => {
    if (res.depth > (m.deepest ?? 0)) m.deepest = res.depth;
    if (res.died) m.deaths++;
    if (shardsOf[i]) m.bag.warden_shard = (m.bag.warden_shard ?? 0) + shardsOf[i];
    if (wardens >= start) agentSpoils(g, m, 'warden', (wardens - start + 1) / n, wardens);
    const gold = i === 0 ? out.gold - each * (n - 1) : each;
    if (gold > 0) m.gold += gold;
  });
  if (out.gold > 0) g.ledger('in', 'delve', out.gold);
  if (item && itemFor) g.sim.receiveItem(itemFor, item);
  const record = res.depth > prevs[0];
  const road = sd && !res.died && res.depth >= ROAD_DEPTH ? SIGIL_ROAD[sd.id] : undefined;
  if (road) seenOnRoad(g, road, a.name);
  if (!g.sim.isQuiet) {
    let line: string;
    // (each draw stays the sim's own, the words are the chat's: rested lines first)
    const told = (pool: string[]) => (r.pick(pool), g.sim.chatter.own(pool));
    const reward = (solo: boolean) =>
      out.item ? `[${out.item}]` : out.gold ? `${out.gold} gold` : out.shards ? `${out.shards} warden's splinter${out.shards > 1 ? 's' : ''}` : solo ? 'my life' : 'nothing but bruises';
    if (n > 1) {
      const names = party.slice(1).map((m) => m.name);
      const where = sd ? `the ${sd.biome.name}` : 'the Stair';
      line = told(res.died ? PARTY_LINES_DIED : PARTY_LINES_OK).replace('{pc}', names.join(', ')).replace('{p}', joinNames(names)).replace('{w}', where).replace('{r}', reward(false));
    } else if (sd) {
      line = told(res.died ? SIGIL_LINES_DIED : SIGIL_LINES_OK).replace('{s}', MAT[sd.id].name).replace('{b}', sd.biome.name).replace('{r}', reward(true));
    } else if (cuttings.length && !res.died) line = told(CUTTING_LINES).replace('{c}', MAT[cuttings[0]].name);
    else {
      const pool = record && !res.died && prevs[0] > 0 ? DELVE_LINES_RECORD : res.died ? DELVE_LINES_DIED : DELVE_LINES_OK;
      line = told(pool);
    }
    if (start > 1) line += r.pick(CHECKPOINT_TAILS).replace('{c}', String(start));
    g.say(a.name, line.replace('{d}', String(res.depth)), 'world');
  }
  party.forEach((m, i) => {
    const rec = res.depth > prevs[i];
    if (rec && res.depth >= 5) g.sim.recordDeed(m, n > 1 ? `Reached depth ${res.depth} of the Hollow Stair in a party of ${n}` : `Reached depth ${res.depth} of the Hollow Stair`);
    else if (sd && !res.died && res.depth >= 5) g.sim.recordDeed(m, `Walked the ${sd.biome.name} to depth ${res.depth}`);
    else if (n > 1 && !res.died && i === 0 && res.depth >= 10) g.sim.recordDeed(m, `Led a party of ${n} to depth ${res.depth} of the Hollow Stair`);
  });
  return out;
}

// ------------------------------------------------------------------ Dungeon 4.0: sigil carvers (market supply)
/** Carvings a smith makes for the post when it runs short: the two rarer sigils (gloam sigils already flow from every forge). */
export const SIGIL_RECIPES: Recipe[] = SIGILS.filter((d) => d.id !== 'sigil_gloam').map((d) => RECIPES.find((x) => x.outMat?.id === d.id)!).filter(Boolean);
/** Sigils on the post's sell side. */
// (R2.1: the book's index for the material, not a walk of the whole book; the same sum in the same order)
export const sigilSupply = (g: Game, id: SigilId) => bookDepth(g.s.market, id, 'sell');
/** The post is short of this sigil: none for sale (and not a glut the carver remembers), or it sells well above its worth. */
export function sigilShort(g: Game, a: AgentState, id: SigilId): boolean {
  const belief = a.beliefs[id] ?? MAT[id].baseValue;
  return belief > MAT[id].baseValue * 1.15 || (belief >= MAT[id].baseValue * 0.7 && sigilSupply(g, id) === 0);
}
/** Over this multiple of its worth any able smith (not only the trade-minded) takes up carving a sigil. */
export const SIGIL_EAGER = 1.6;
const smithOk = (a: AgentState, rcp: Recipe) => {
  if (levelForXp(a.xp[rcp.skill] ?? 0) < rcp.level) return false;
  if (a.personality === 'crafter' || a.personality === 'merchant' || a.personality === 'hunter') return true;
  // Dungeon 5.0: a dear sigil draws other smiths to the forge too (supply follows price)
  const id = rcp.outMat?.id;
  return isSigil(id) && (a.beliefs[id] ?? MAT[id].baseValue) > MAT[id].baseValue * SIGIL_EAGER;
};
const has = (a: AgentState, rcp: Recipe) => rcp.inputs.every((i) => (a.bag[i.id] ?? 0) >= i.qty);
/** The plain smelt for a carving input (bars), if this smith can do it. */
function smeltFor(a: AgentState, mat: string): Recipe | undefined {
  return RECIPES.find((x) => x.outMat?.id === mat && !x.patron && x.inputs.every((i) => i.id !== 'warden_shard') && smithOk(a, x));
}

/**
 * A smith standing at the post works toward a sigil the post is short of: carves it when the bag holds everything,
 * or first smelts the missing bar from ore they hold. The sim crafts the returned recipe (a sigil is listed below).
 */
export function sigilCarveRecipe(g: Game, a: AgentState): Recipe | null {
  for (const rcp of SIGIL_RECIPES) {
    if (!smithOk(a, rcp) || !sigilShort(g, a, rcp.outMat!.id as SigilId)) continue;
    if (has(a, rcp)) return rcp;
    if ((a.bag.warden_shard ?? 0) < 2) continue;
    for (const i of rcp.inputs) {
      if ((a.bag[i.id] ?? 0) >= i.qty) continue;
      const sm = smeltFor(a, i.id);
      if (sm && has(a, sm)) return sm;
    }
  }
  return null;
}
/** Carving pays at most this much over a sigil's base worth (a scarce sigil must not price its inputs to the moon). */
const CARVE_WORTH_CAP = 1.5;
/** What a smith buys to carve the scarce sigils (qty, and the most they would pay per unit from the sigil's worth). */
export function sigilCarverNeeds(g: Game, a: AgentState): Record<string, { qty: number; pay: number }> {
  const out: Record<string, { qty: number; pay: number }> = {};
  if (a.gold < 300) return out;
  const add = (id: string, qty: number, pay: number) => {
    const cur = out[id];
    out[id] = { qty: Math.max(cur?.qty ?? 0, qty), pay: Math.max(cur?.pay ?? 0, pay) };
  };
  for (const rcp of SIGIL_RECIPES) {
    const id = rcp.outMat!.id as SigilId;
    if (!smithOk(a, rcp) || !sigilShort(g, a, id)) continue;
    const worth = clamp(a.beliefs[id] ?? 0, MAT[id].baseValue, MAT[id].baseValue * CARVE_WORTH_CAP);
    const base = rcp.inputs.reduce((s, i) => s + i.qty * MAT[i.id].baseValue, 0);
    for (const i of rcp.inputs) {
      const pay = (worth * 0.85 * MAT[i.id].baseValue) / base;
      add(i.id, i.qty * 2, pay);
      // the bar can come from ore at the smith's own forge
      const sm = smeltFor(a, i.id);
      if (sm) for (const j of sm.inputs) add(j.id, j.qty * 2, (pay * (sm.outMat?.qty ?? 1) * MAT[j.id].baseValue) / sm.inputs.reduce((s, k) => s + k.qty * MAT[k.id].baseValue, 0));
    }
  }
  return out;
}
const CARVE_LINES = [
  'carved a {s} at the forge. the post had none, so it is up now',
  'fresh {s} on the post, still warm from the forge',
  'nobody was selling a {s}, so I carved one. it is listed',
  'not one {s} on the post, so I made it my evening. up now',
  'there is a {s} on the post again. you are welcome, and good luck in there',
  'one {s}, carved, listed, and my thumb is still attached',
];
/** Chat about a carving (only when the post really had none, so the line is true). */
export function sigilCarvedNews(g: Game, a: AgentState, rcp: Recipe, r: RNG) {
  const id = rcp.outMat!.id as SigilId;
  if (!isSigil(id) || g.sim.isQuiet || !a.online || sigilSupply(g, id) > 0 || !r.chance(0.35)) return;
  g.say(a.name, (r.pick(CARVE_LINES), g.sim.chatter.own(CARVE_LINES)).replace('{s}', MAT[id].name), 'trade');
}
