/**
 * The Marchbook's pictures (docs/design/wiki2.md §2.6, §4): a thing as it stands in the world, on a dark stage at the head
 * of an infobox or a card, and small beside its name in a table. The sprites are the game's own; each is painted once.
 * Without a page to draw on (tests) a sprite gives '', an item's icon is there all the same.
 */
import { hash2 } from '../../core/rng';
import { CROP } from '../../data/crops';
import { BASE, MAT, NODE_DEFS } from '../../data/items';
import { PEATMAW } from '../../data/keepingpool';
import { MONSTER, RIFT_BOSSES } from '../../data/monsters';
import { ROOTGRUBBER } from '../../data/places';
import { RECIPE } from '../../data/recipes';
import { SKILL_BY_ID } from '../../data/skills';
import { TRAP_TIERS } from '../../data/trapping';
import { PERSON, type PersonId } from '../../data/townsfolk';
import { SETS, UNIQUE } from '../../data/uniques';
import { WORLD_BOSS } from '../../data/worldbosses';
import type { Picture } from '../../game/wikitypes';
import { stairwellSprite } from '../../render/delveprops';
import { clodSprite } from '../../render/kiln';
import { cragSprite, cropSprite, herbSprite, lookOfMonster, monsterSprite, rockSprite, snareSprite, treeSprite, warrenSprite } from '../../render/sprites';
import { gearIcon, goodIcon } from '../kit/kit';
import { skillIcon } from '../kit/signs';

/** A place as it stands in this world: only the game knows (render/places.ts `placeSprite`). */
export type PlacePainter = (key: string) => HTMLCanvasElement | null;

// ------------------------------------------------------------------ what each thing looks like

/** What the renderer paints nodes with (render/renderer.ts keeps these to itself: TREE_LOOK, CRAG_LOOK, ROCK_LOOK, HERB_LOOK). */
const TREES: Record<string, [string, string, string]> = { tree_pine: ['pine', '#285a3c', '#5a3a22'], tree_oak: ['mast', '#4f862c', '#6b4423'], tree_ash: ['ash', '#c9c3a4', '#4f463e'], tree_iron: ['iron', '#3e4a52', '#2a2a30'] };
const CRAGS: Record<string, [string, string]> = { crag_field: ['#a8a090', '#6f8a4a'], crag_slate: ['#5e6a6c', '#4f6a48'] };
const ROCKS: Record<string, [string, string]> = { rock_copper: ['#7a6a5c', '#d88a4a'], rock_iron: ['#6a6a70', '#c8c8d0'], rock_cobalt: ['#4f5560', '#4d82ec'], rock_star: ['#3a3a50', '#efe8ff'] };
const HERBS: Record<string, [string, string, string]> = { herb_dawnpetal: ['bloom', '#5f9a3a', '#f2d36b'], herb_mirewort: ['spike', '#4f7a3a', '#9ad07a'], herb_emberthistle: ['spike', '#5a5a3a', '#ff6a3a'], herb_rimebell: ['bell', '#6a8aa0', '#d8e8ff'] };

/** The signs of the stations' own windows (panels/crafting.ts CREST), and of the two counters. */
const SIGNS: Readonly<Record<string, string>> = { forge: '🔨', hearth: '🍳', workbench: '🏹', alembic: '⚗', lodge: '🧿', tannery: '🧵', yard: '🧱', kiln: '🏺', circle: '✨', field: '🌱', post: '⚖', counter: '🧺' };

type Ground = 'town' | 'green' | 'fen' | 'ash' | 'snow' | 'water' | 'dark';
/** The stage by its land: the air behind, the ground, and what grows or lies on it. */
const STAGE: Readonly<Record<Ground, readonly [air: string, ground: string, stroke: string]>> = {
  town: ['#2a2319', '#4b3e2a', '#6a583c'],
  green: ['#1e291c', '#35472b', '#50693a'],
  fen: ['#1d2520', '#333e2d', '#536040'],
  ash: ['#2a1e19', '#45332a', '#68503f'],
  snow: ['#25303a', '#5b6b77', '#8b9eaa'],
  water: ['#17262c', '#22434e', '#3f6f7c'],
  dark: ['#131013', '#262026', '#40363d'],
};
const LANDS: readonly Ground[] = ['town', 'green', 'fen', 'ash', 'snow'];

interface Scene {
  ground: Ground;
  /** What stands there: a sprite, how far right (0 to 1), how far down its feet are. The first is the thing itself. */
  stands: readonly (readonly [HTMLCanvasElement, number, number])[];
  /** Or an icon's html over the stage. */
  icon?: string;
}
const alone = (ground: Ground, c: HTMLCanvasElement): Scene => ({ ground, stands: [[c, 0.5, 0.88]] });
const shown = (icon: string, ground: Ground = 'dark'): Scene | null => (icon ? { ground, stands: [], icon } : null);
const beast = (d: { id: string; shape: string; color: string; accent: string }) => monsterSprite(lookOfMonster(d.id, d.shape), d.color, d.accent, 0, false);
const tierOf = (key: string): number => NODE_DEFS.find((n) => n.id === key)?.tier ?? 1;

function greatOne(key: string): Scene {
  const wb = WORLD_BOSS[key];
  if (wb) return alone(LANDS[wb.zone] ?? 'green', monsterSprite(wb.shape, wb.color, wb.accent, 0, false));
  const rift = RIFT_BOSSES.find((b) => b.id === key);
  if (rift) return alone('dark', monsterSprite('boss', rift.color, rift.accent, 0, false));
  if (key === 'gw_den') return alone('green', beast(ROOTGRUBBER));
  if (key === 'mf_pool') return alone('fen', beast(PEATMAW));
  return alone('dark', stairwellSprite(false));
}

function resource(key: string): Scene | null {
  if (TREES[key]) return alone(key === 'tree_ash' ? 'ash' : key === 'tree_iron' ? 'snow' : 'green', treeSprite(...TREES[key]));
  if (ROCKS[key]) return alone(LANDS[tierOf(key)] ?? 'green', rockSprite(...ROCKS[key], false));
  if (CRAGS[key]) return alone(key === 'crag_slate' ? 'fen' : 'green', cragSprite(...CRAGS[key], false));
  if (HERBS[key]) return alone(LANDS[tierOf(key)] ?? 'green', herbSprite(...HERBS[key], false));
  if (CROP[key]) return alone('town', cropSprite(3, CROP[key].leaf, CROP[key].fruit));
  const w = TRAP_TIERS.find((x) => `warren_${x.critter}` === key);
  if (w) return { ground: LANDS[w.zone] ?? 'green', stands: [[warrenSprite(w.mound), 0.44, 0.8], [snareSprite(w.fur, false), 0.72, 0.92]] };
  if (key === 'clay_red' || key === 'clay_blue') return { ground: 'town', stands: [[clodSprite(key), 0.42, 0.74], [clodSprite(key), 0.58, 0.9]] };
  const node = NODE_DEFS.find((n) => n.id === key);
  return node && MAT[node.yields] ? shown(goodIcon(node.yields), 'water') : null;
}

function land(key: string): Scene | null {
  const dead = () => treeSprite('dead', '#5a4a3a', '#5b4a3c'), snowy = () => treeSprite('snowpine', '#4a6a5a', '#5a4632'), tree = (id: string) => treeSprite(...TREES[id]);
  const stands: Record<string, () => Scene['stands']> = {
    1: () => [[tree('tree_pine'), 0.26, 0.72], [tree('tree_pine'), 0.76, 0.74], [tree('tree_oak'), 0.5, 0.92]],
    2: () => [[dead(), 0.3, 0.74], [herbSprite(...HERBS.herb_mirewort, false), 0.7, 0.78], [cragSprite(...CRAGS.crag_slate, false), 0.52, 0.93]],
    3: () => [[dead(), 0.28, 0.72], [tree('tree_ash'), 0.72, 0.76], [rockSprite(...ROCKS.rock_cobalt, false), 0.46, 0.93]],
    4: () => [[snowy(), 0.26, 0.74], [snowy(), 0.76, 0.76], [snowy(), 0.52, 0.93]],
  };
  return stands[key] ? { ground: LANDS[+key], stands: stands[key]() } : null;
}

function sceneOf(p: Picture, place?: PlacePainter): Scene | null {
  switch (p.kind) {
    case 'beast': return MONSTER[p.key] ? alone(LANDS[MONSTER[p.key].zone] ?? 'green', beast(MONSTER[p.key])) : null;
    case 'boss': return greatOne(p.key);
    case 'res': return resource(p.key);
    case 'land': return land(p.key);
    case 'place': {
      const site = place?.(p.key);
      return site ? alone('green', site) : null;
    }
    default: return shown(signOf(p.kind, p.key));
  }
}

/** Html of what the game shows as an icon: goods, gear, trades, stations. '' for anything else. */
function signOf(kind: Picture['kind'], key: string, tier?: number, name?: string): string {
  if (kind === 'item') return MAT[key] ? goodIcon(key) : '';
  if (kind === 'gear') return BASE[key] ? gearIcon(key, tier, name) : '';
  if (kind === 'skill') return SKILL_BY_ID[key as keyof typeof SKILL_BY_ID] ? skillIcon(key) : '';
  if (kind === 'station') return SIGNS[key] ?? '';
  if (kind === 'unique') return UNIQUE[key] ? gearIcon(UNIQUE[key].base, UNIQUE[key].tier, UNIQUE[key].name) : '';
  if (kind === 'set') return '✨';
  if (kind === 'shop') return SIGNS[key] ?? '';
  if (kind === 'person') return SIGNS[PERSON[key as PersonId]?.station ?? ''] ?? '👤';
  if (kind === 'list') return key.startsWith('making.') ? (SIGNS[key.slice(7)] ?? '') : '';
  return '';
}

// ------------------------------------------------------------------ painting

const canPaint = (): boolean => typeof document !== 'undefined';
function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** The stage in the sprites' own pixels; page.css shows one as three or four, and as much of its width as there is room for. Twice as many for what is too big for it. */
const STAGE_W = 128;
const STAGE_H = 36;
/** What stands there keeps to the middle. */
const MIDDLE = 64;
function paint(s: Scene, seed: number): string {
  const k = s.stands.some(([c]) => c.height > STAGE_H - 4 || c.width > MIDDLE - 8) ? 2 : 1;
  const W = STAGE_W * k, H = STAGE_H * k, line = Math.round(H * 0.6);
  const [c, x] = sheet(W, H);
  const roll = (a: number, b: number) => hash2(a, b, seed);
  const [air, ground, stroke] = STAGE[s.ground];
  x.fillStyle = air;
  x.fillRect(0, 0, W, H);
  x.fillStyle = ground;
  // (the far edge of the ground is not a ruler's)
  for (let px = 0; px < W; px += 2) x.fillRect(px, line + Math.floor(roll(px >> 2, 7) * 2 * k), 2, H);
  x.fillStyle = stroke;
  for (let i = 0; i < 52 * k; i++) {
    const px = Math.floor(roll(i, 11) * W), py = line + 3 + Math.floor(roll(i, 12) * (H - line - 4));
    if (s.ground === 'water') x.fillRect(px, py, 3 + Math.floor(roll(i, 13) * 4), 1);
    else if (s.ground === 'green' || s.ground === 'fen') (x.fillRect(px, py - 1, 1, 2), x.fillRect(px + 1, py, 1, 1));
    else x.fillRect(px, py, 1 + Math.floor(roll(i, 13) * 2), 1);
  }
  for (const [spr, u, v] of s.stands) {
    const mid = Math.round(W / 2 + (u - 0.5) * MIDDLE * k), foot = Math.round(H * v), r = Math.round(spr.width * 0.4);
    x.fillStyle = 'rgba(0,0,0,0.35)';
    x.fillRect(mid - r, foot - 2, r * 2, 2);
    x.fillRect(mid - r + 2, foot, r * 2 - 4, 1);
    x.drawImage(spr, Math.round(mid - spr.width / 2), foot - spr.height);
  }
  return c.toDataURL();
}

/** What is drawn of a sprite, without the empty rows and columns round it. */
function bounds(spr: HTMLCanvasElement): [x: number, y: number, w: number, h: number] {
  const { width: W, height: H } = spr, px = spr.getContext('2d')!.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 3; i < px.length; i += 4) {
    if (!px[i]) continue;
    const x = ((i - 3) / 4) % W, y = Math.floor((i - 3) / 4 / W);
    ((x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
  }
  return x1 < 0 ? [0, 0, W, H] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
/** A sprite as large as a square of 32 holds: made larger in whole pixels first, then brought down softly, so that one of 20 pixels is not left small. */
const SMALL = 32;
function shrink(spr: HTMLCanvasElement): string {
  const [c, x] = sheet(SMALL, SMALL), [sx, sy, sw, sh] = bounds(spr), side = Math.max(sw, sh), up = Math.ceil(SMALL / side);
  const [big, bx] = sheet(sw * up, sh * up);
  bx.imageSmoothingEnabled = false;
  bx.drawImage(spr, sx, sy, sw, sh, 0, 0, big.width, big.height);
  const w = Math.max(1, Math.round((sw * SMALL) / side)), h = Math.max(1, Math.round((sh * SMALL) / side));
  x.imageSmoothingQuality = 'high';
  x.drawImage(big, (SMALL - w) >> 1, (SMALL - h) >> 1, w, h);
  return c.toDataURL();
}

const STAGES = new Map<string, string>();
const SMALLS = new Map<string, string>();
const seedOf = (id: string): number => [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) | 0, 7);
/** Paints once; a place without its painter is not remembered as a blank. */
function once(book: Map<string, string>, id: string, make: () => string): string {
  const had = book.get(id);
  if (had !== undefined) return had;
  const src = make();
  if (src) book.set(id, src);
  return src;
}

/** The big picture of a page: what stands on the stage, '' when there is nothing to show. */
export function pictureHtml(p: Picture, place?: PlacePainter): string {
  const sign = signOf(p.kind, p.key);
  if (!sign && !canPaint()) return '';
  let icon = sign;
  const src = canPaint()
    ? once(STAGES, sign ? 'stage' : `${p.kind}.${p.key}`, () => {
        const s = sign ? shown(sign) : sceneOf(p, place);
        return s ? (s.icon && !sign ? `${paint(s, 7)}|${s.icon}` : paint(s, seedOf(p.key))) : '';
      })
    : '';
  if (!sign && !src) return '';
  const cut = src.indexOf('|');
  if (cut >= 0) icon = src.slice(cut + 1);
  const img = src ? `<img src="${cut < 0 ? src : src.slice(0, cut)}" alt="" draggable="false">` : '';
  return `<div class="wp-pic" aria-hidden="true">${img}${icon ? `<span class="wp-thing">${icon}</span>` : ''}</div>`;
}

/** The small picture beside a name: by the page it leads to, and by the line of a table, which knows the tier. '' for none. */
export function iconHtml(id: string, row = '', text = '', place?: PlacePainter): string {
  const icon = signFor(id, row, text);
  if (icon) return `<span class="wp-i" aria-hidden="true">${icon}</span>`;
  const dot = id.indexOf('.');
  const kind = id.slice(0, dot) as Picture['kind'], key = id.slice(dot + 1);
  if (!canPaint() || !['beast', 'boss', 'res', 'land', 'place'].includes(kind)) return '';
  const src = once(SMALLS, id, () => {
    const s = sceneOf({ kind, key }, place);
    return s?.icon ? s.icon : s?.stands.length ? shrink(s.stands[kind === 'land' ? s.stands.length - 1 : 0][0]) : '';
  });
  return src && `<span class="wp-i" aria-hidden="true">${src.startsWith('data:') ? `<img src="${src}" alt="" draggable="false">` : src}</span>`;
}

function signFor(id: string, row: string, text: string): string {
  // (a recipe's line knows the metal; where the name leads elsewhere, to a station or a beast, that is what is shown)
  const made = /^(?:item|gear)\.|^$/.test(id) ? RECIPE[row] : undefined;
  if (made?.outGear) return signOf('gear', made.outGear.base, made.outGear.tier, made.name);
  if (made?.outMat) return signOf('item', made.outMat.id);
  const dot = id.indexOf('.');
  if (dot > 0) return signOf(id.slice(0, dot) as Picture['kind'], id.slice(dot + 1));
  // what the player's record names and has no page: its name says what it is
  const u = Object.values(UNIQUE).find((x) => x.name === text);
  if (u) return signOf('gear', u.base, u.tier, u.name);
  const piece = SETS.flatMap((s) => s.pieces).find((p) => p.name === text);
  if (piece) return signOf('gear', piece.base, undefined, piece.name);
  if (row === 'post' || row === 'counter') return SIGNS[row];
  return signOf('item', row);
}
