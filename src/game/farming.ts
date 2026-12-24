import { CROP, CROPS, CROP_BY_SEED, PLOT_COUNT, PLOT_UNLOCKS, type CropDef } from '../data/crops';
import { MAT } from '../data/items';
import { HEAD_START_MOST, SEEDPOT_HEAD } from '../data/kiln';
import { levelForXp } from '../data/skills';
import { mine } from './actor';
import type { Game } from './game';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { cropLore, cropTuning, playerFieldLore } from './lore';
import { noteGot, noteHarvest, noteHaul } from './spoils';
import type { PlotState } from './state';

/**
 * Cultivation: the player's plots on the Tilled Field. Crops grow over real time (ms timestamps), so they keep
 * growing while the game is closed. Ripe crops never wither: they simply wait to be harvested.
 */

export type PlotView = { i: number; unlocked: boolean; unlockAt: number; plot: PlotState | null; crop?: CropDef; pct: number; ripe: boolean; left: number };

export function plotsUnlocked(cultivationXp: number): number {
  const l = levelForXp(cultivationXp);
  return PLOT_UNLOCKS.filter((u) => l >= u).length;
}

/** Growth fraction 0..1 of a planted plot at real time `nowMs`. */
export function growth(p: PlotState, nowMs: number): number {
  const c = CROP[p.crop];
  if (!c) return 1;
  const el = (nowMs - p.at) / 1000;
  return Math.max(0, Math.min(1, el / c.grow));
}

/**
 * Gathering 3: when a seed sown now counts as planted (ms). Crop lore and the shelf's Cultivation row give it a head
 * start: the plot's clock starts part of the way through the growing time (no saved field: just an earlier `at`).
 */
export function sownAt(g: Game, c: CropDef, nowMs: number): number {
  const hs = cropTuning(g.s, c.id, mine(g)).headStart;
  return hs > 0 ? nowMs - Math.round(c.grow * 1000 * Math.min(0.5, hs)) : nowMs;
}

/**
 * A seed sown in a seedpot (data/kiln.ts): what the pot adds to a head start that began at `at`, in ms: SEEDPOT_HEAD of
 * the growing time, all head starts together never over HEAD_START_MOST. 0: a pot would gain nothing here.
 */
export function potHead(c: CropDef, at: number, nowMs: number): number {
  const had = (nowMs - at) / (c.grow * 1000);
  return Math.round(Math.max(0, Math.min(SEEDPOT_HEAD, HEAD_START_MOST - had)) * c.grow * 1000);
}

/**
 * Gathering 3: a ripe crop's harvest (field plots and garden beds alike): how many crops, a seed back or not, and the
 * xp, with the player's crop lore applied. Rolls in the order the plain harvest always did, then the lore's extra.
 */
export function rollHarvest(g: Game, c: CropDef): { q: number; seedBack: number; xp: number } {
  const t = cropTuning(g.s, c.id, mine(g));
  const bonus = g.r.chance(Math.min(0.5, (g.level('cultivation') - c.level) * 0.02)) ? 1 : 0;
  let q = g.r.int(c.yield[0], c.yield[1]) + bonus;
  if (t.extra > 0 && g.r.chance(t.extra)) q++;
  return { q, seedBack: c.seedBack + t.seedBack, xp: Math.round(c.xp * t.xpMul) };
}

/** Visual stage 0..3 (3 = ripe). */
export function growthStage(p: PlotState, nowMs: number): number {
  const g = growth(p, nowMs);
  return g >= 1 ? 3 : g >= 0.6 ? 2 : g >= 0.25 ? 1 : 0;
}

export function plotViews(g: Game, nowMs = Date.now()): PlotView[] {
  const plots = (g.p.plots ??= []);
  const open = plotsUnlocked(g.p.xp.cultivation ?? 0);
  const out: PlotView[] = [];
  for (let i = 0; i < PLOT_COUNT; i++) {
    const plot = plots[i] ?? null;
    const crop = plot ? CROP[plot.crop] : undefined;
    const pct = plot ? growth(plot, nowMs) : 0;
    out.push({ i, unlocked: i < open, unlockAt: PLOT_UNLOCKS[i], plot, crop, pct, ripe: !!plot && pct >= 1, left: crop && plot ? Math.max(0, crop.grow - (nowMs - plot.at) / 1000) : 0 });
  }
  return out;
}

/** Seeds the player could plant right now (owned and level-allowed). */
export function plantableSeeds(g: Game): CropDef[] {
  const l = g.level('cultivation');
  return CROPS.filter((c) => c.level <= l && countMat(g.p.inv, c.seed) > 0);
}

function nearField(g: Game) {
  return g.nearStation('field', 4.5);
}

/** `pot`: in a seedpot, while the bags hold one. */
export function plant(g: Game, i: number, seedId: string, nowMs = Date.now(), pot = false): boolean {
  const c = CROP_BY_SEED[seedId];
  if (!c) return false;
  if (!nearField(g)) return (g.toast('Stand at the Tilled Field.', '#ff8080'), false);
  if (c.shade) return (g.toast(`${c.name} shrinks from the open sky: it needs a shaded bed at the croft.`, '#ff8080'), false);
  if (i < 0 || i >= plotsUnlocked(g.p.xp.cultivation ?? 0)) return (g.toast('That plot is not yours yet.', '#ff8080'), false);
  const plots = (g.p.plots ??= []);
  if (plots[i]) return false;
  if (g.level('cultivation') < c.level) return (g.toast(`Requires Cultivation level ${c.level}`, '#ff8080'), false);
  if (!removeMat(g.p.inv, seedId, 1)) return (g.toast(`You have no ${MAT[seedId].name}.`, '#ff8080'), false);
  while (plots.length <= i) plots.push(null);
  let at = sownAt(g, c, nowMs);
  const head = pot ? potHead(c, at, nowMs) : 0;
  const potted = head > 0 && removeMat(g.p.inv, 'ware_seedpot', 1);
  if (potted) at -= head;
  plots[i] = { crop: c.id, at };
  g.addXp('cultivation', Math.round(c.xp * 0.1));
  g.emit('inv');
  g.emit('field');
  g.act('plant', seedId, 1, potted ? 'pot' : undefined);
  return true;
}

/** Plant the same seed in every empty unlocked plot. Returns how many were planted. */
export function plantAll(g: Game, seedId: string, nowMs = Date.now(), pot = false): number {
  let n = 0;
  for (const v of plotViews(g, nowMs)) if (v.unlocked && !v.plot && countMat(g.p.inv, seedId) > 0 && plant(g, v.i, seedId, nowMs, pot)) n++;
  return n;
}

export function harvest(g: Game, i: number, nowMs = Date.now()): number {
  if (!nearField(g)) return (g.toast('Stand at the Tilled Field.', '#ff8080'), 0);
  const plots = (g.p.plots ??= []);
  const p = plots[i];
  if (!p) return 0;
  const c = CROP[p.crop];
  if (!c) {
    plots[i] = null;
    return 0;
  }
  if (growth(p, nowMs) < 1) return 0;
  // a little more from the same soil as you get better at it (and as you learn the crop: Gathering 3)
  const h = rollHarvest(g, c);
  const q = h.q;
  if (!canAddMat(g.p.inv, c.id, q)) return (g.toast('Your bags are full!', '#ff7070'), 0);
  addMat(g.p.inv, c.id, q);
  plots[i] = null;
  let seed = 0;
  noteHarvest(g, c.id);
  if (g.r.chance(h.seedBack)) {
    noteHaul(g, c.id, c.seed, 1);
    noteGot(g, c.seed, 1);
    if (canAddMat(g.p.inv, c.seed, 1)) {
      addMat(g.p.inv, c.seed, 1);
      seed = 1;
    }
  }
  g.p.stats.gathered += q;
  const t = g.world.plotTile(i);
  if (t) g.float(t[0] + 0.5, t[1] - 0.2, `+${q} ${c.name}${seed ? ' +1 seed' : ''}`, MAT[c.id].color);
  g.addXp('cultivation', h.xp);
  playerFieldLore(g, cropLore(c.id), 1, t?.[0] ?? g.p.x, t?.[1] ?? g.p.y);
  g.act('harvest', c.id, q);
  g.emit('sfx', 'gather', 'herbalism');
  g.emit('inv');
  g.emit('field');
  g.checkGoals();
  return q;
}

export function harvestAll(g: Game, nowMs = Date.now()): number {
  let n = 0;
  for (const v of plotViews(g, nowMs)) if (v.ripe) n += harvest(g, v.i, nowMs);
  return n;
}

/** Seed stock at the General Goods (cheap; a small gold sink). */
export function seedStock(): { id: string; price: number }[] {
  return CROPS.map((c) => ({ id: c.seed, price: c.seedPrice }));
}

// ------------------------------------------------------------------ simulated adventurers
/** Best crop an adventurer can tend at this Cultivation level. */
export function bestCropFor(level: number): CropDef {
  let best = CROPS[0];
  for (const c of CROPS) if (c.level <= level) best = c;
  return best;
}

/**
 * How much an adventurer leans toward each crop they can grow: value per tending second by their price `value`
 * (squared, so a clearly better crop wins most of the time but not always), with a pull toward the newest crop (it
 * teaches the most) and toward `favour` (a crop the Granary's seasonal call wants). Growers spread across crops in
 * proportion, so a glutted crop is partly left fallow and a scarce one partly replanted, without everyone stampeding.
 */
export function cropWeights(level: number, value: (id: string) => number, favour?: string): { crop: CropDef; w: number }[] {
  const top = bestCropFor(level);
  return CROPS.filter((c) => c.level <= level).map((c) => {
    const rate = 1 + Math.min(0.4, (level - c.level) * 0.01);
    const v = value(c.id) * rate * (c === top ? 1.15 : 1) * (c.id === favour ? 1.3 : 1);
    return { crop: c, w: Number.isFinite(v) && v > 0 ? v * v : 0 };
  });
}

/** Pick a crop by cropWeights; `roll` in [0, 1). */
export function agentPickCrop(level: number, value: (id: string) => number, favour: string | undefined, roll: number): CropDef {
  const ws = cropWeights(level, value, favour);
  const tot = ws.reduce((t, x) => t + x.w, 0);
  if (!(tot > 0)) return bestCropFor(level);
  let r = roll * tot;
  for (const x of ws) if ((r -= x.w) < 0) return x.crop;
  return ws[ws.length - 1].crop;
}

/**
 * One tending cycle on the commons rows (live and offline): adventurers tend shared rows rather than owning plots,
 * so a cycle of `seconds` gives crops at a pace comparable to wild gathering.
 */
export function agentTendYield(level: number, seconds: number, roll: number, crop?: CropDef): { crop: CropDef; qty: number; xp: number } {
  const c = crop && crop.level <= level ? crop : bestCropFor(level);
  // ~one crop per 10 s of tending at the crop's tier, a bit faster with skill
  const rate = (1 / 10) * (1 + Math.min(0.4, (level - c.level) * 0.01));
  const qty = Math.floor(seconds * rate * (0.6 + roll * 0.4));
  return { crop: c, qty, xp: qty * c.xp * 0.08 };
}
