/**
 * What reaches the player's ears from the realm around them (Sound 4), read from the real game state a few times a
 * second: where an open rift and a waking world boss are, how many adventurers stand close and which of them are
 * walking, and whether a hearth is near inside a settlement's walls. Sound 5 adds the weather (the Greyrun's drizzle,
 * the gusts), how busy the Trading Post is, crews fighting at a camp or a warren, and tonight's guest at the croft.
 * Fills a reused `Hearing` (no allocation per scan); the sounds themselves are in realm.ts, their rules in scene.ts.
 */

import { STRUCTS } from '../data/homestead';
import { CAMP_REF } from '../game/camps';
import type { Game } from '../game/game';
import { croftGuest, structLevel } from '../game/homestead';
import { MARKET, marketBusy } from './scene';
import { RAID_REF } from '../game/raids';
import { festivalAt, seasonAt } from '../game/seasons';
import type { AgentState } from '../game/state';
import { othersOf } from '../net/folkview';
import { activeWorldBoss } from '../game/worldboss';
import { stepKind } from './ambience';
import type { StepKind } from './calls';

/** Tiles within which adventurers make a crowd (about the screen around the player). */
export const CROWD_R = 12;
/** What one who fights adds to the crowd's murmur, against one who stands about. */
export const FIGHTS_HUSH = 0.2;
/** Tiles within which an adventurer's footsteps are heard. */
export const STEP_R = 10;
/** The nearest adventurers remembered (their murmurs, their spoken lines). */
export const MAX_NEAR = 12;
/** The nearest walking adventurers whose steps are heard. */
export const MAX_STEPPERS = 5;
/** Tiles within which a fight at a camp or a warren is heard. */
export const BATTLE_R = 70;
/** A fighter this close (tiles) to their foe is in the thick of it (not still walking there). */
const ENGAGED = 4;
/** The cottage's place in the croft (its slot, tiles from the fence's corner): its fire is at the middle. */
const COTTAGE = STRUCTS.find((s) => s.id === 'cottage')!.slot;

export interface Hearing {
  /** Below ground: nothing of the surface is heard. */
  delve: boolean;
  /** The listener (the player) at the last scan. */
  x: number;
  y: number;
  /** 0 by day, 1 at night (render/daylight.ts). */
  night: number;
  /** Distance (tiles) and east-west offset to the open rift; Infinity when none is open. */
  riftD: number;
  riftDx: number;
  /** The same for the world boss while it walks the realm. */
  bossD: number;
  bossDx: number;
  /** The crowd: adventurers within CROWD_R, each counted by its closeness (1 within 3 tiles), and its weighted offset. */
  crowd: number;
  crowdDx: number;
  /** The nearest adventurers within CROWD_R, nearest first (the first `nearN` are valid). */
  near: (AgentState | null)[];
  nearD: Float64Array;
  nearN: number;
  /** The nearest walking adventurers within STEP_R and the ground under each. */
  steppers: (AgentState | null)[];
  stepD: Float64Array;
  stepKinds: StepKind[];
  stepN: number;
  /** Inside a settlement's walls (town, an outpost), and the distance and offset to the nearest hearth. */
  settled: boolean;
  hearthD: number;
  hearthDx: number;
  // ---- Sound 5
  /** The zone underfoot (0 town … 4 Whitewold). */
  zone: number;
  /** The Greyrun's drizzle is falling (a season, so everywhere above ground). */
  rain: boolean;
  /** The wind's strength (render/three/world3d.ts windAt: 0.55 calm … 1), the same gusts the trees bend in. */
  wind: number;
  /** The town's Trading Post: distance and offset (Infinity outside the walls), how busy it is 0..1, a festival on. */
  postD: number;
  postDx: number;
  busy: number;
  fest: boolean;
  /** Market fees paid since the last scan (real fills: coins change hands). */
  tax: number;
  /** The fees counted at the last scan (-1: not yet). */
  taxSeen: number;
  /** Fighters in the thick of a camp's or a warren's fight within BATTLE_R, and the nearest one's distance and offset. */
  battleN: number;
  battleD: number;
  battleDx: number;
  /** Tonight's guest at the croft (staying by the hearth), their distance and offset. */
  guest: AgentState | null;
  guestD: number;
  guestDx: number;
  /** The nearest hearth fire (a settlement's hearth, the croft's cottage once built): distance and offset. */
  fireD: number;
  fireDx: number;
  // ---- a hand-drawn town (townear.ts sets them after the scan)
  /** How much roof the drizzle drums on here, 0..1; -1: as `settled` says. */
  roofs: number;
  /** The side the nearest eaves drip on; NaN: anywhere. */
  eavesPan: number;
  // ---- the open lands (wildear.ts)
  /** How bare to the wind the ground about is, 0 (deep woods) .. 1 (a bare height); -1: as the zone says. */
  open: number;
}

export function newHearing(): Hearing {
  return {
    delve: false,
    x: 0,
    y: 0,
    night: 0,
    riftD: Infinity,
    riftDx: 0,
    bossD: Infinity,
    bossDx: 0,
    crowd: 0,
    crowdDx: 0,
    near: new Array<AgentState | null>(MAX_NEAR).fill(null),
    nearD: new Float64Array(MAX_NEAR),
    nearN: 0,
    steppers: new Array<AgentState | null>(MAX_STEPPERS).fill(null),
    stepD: new Float64Array(MAX_STEPPERS),
    stepKinds: new Array<StepKind>(MAX_STEPPERS).fill('grass'),
    stepN: 0,
    settled: false,
    hearthD: Infinity,
    hearthDx: 0,
    zone: 0,
    rain: false,
    wind: 0.55,
    postD: Infinity,
    postDx: 0,
    busy: 0,
    fest: false,
    tax: 0,
    taxSeen: -1,
    battleN: 0,
    battleD: Infinity,
    battleDx: 0,
    guest: null,
    guestD: Infinity,
    guestDx: 0,
    fireD: Infinity,
    fireDx: 0,
    roofs: -1,
    eavesPan: NaN,
    open: -1,
  };
}

/** Insert `a` at distance `d` into a nearest-first list of capacity `refs.length`; returns the new count. */
function insertNearest(refs: (AgentState | null)[], ds: Float64Array, n: number, a: AgentState, d: number): number {
  const cap = refs.length;
  if (n === cap && d >= ds[cap - 1]) return n;
  let i = Math.min(n, cap - 1);
  while (i > 0 && ds[i - 1] > d) {
    refs[i] = refs[i - 1];
    ds[i] = ds[i - 1];
    i--;
  }
  refs[i] = a;
  ds[i] = d;
  return Math.min(cap, n + 1);
}

/** Trade buckets (market.ts merges fills into 30 s buckets) of the last `window` seconds of world time, every good. */
export function recentTrades(history: Record<string, { t: number }[]>, now: number, window: number): number {
  let n = 0;
  const from = now - window;
  for (const k in history) {
    const s = history[k];
    for (let i = s.length - 1; i >= 0 && s[i].t > from; i--) n++;
  }
  return n;
}

/** One who stands (dx, dy) tiles away joins the crowd, the voices and the steps, if near enough (`crowdDx`: a sum until the scan ends). */
function about(g: Game, h: Hearing, a: AgentState, dx: number, dy: number) {
  if (Math.abs(dx) > CROWD_R || Math.abs(dy) > CROWD_R) return;
  const d = Math.hypot(dx, dy);
  if (d > CROWD_R) return;
  const rt = g.sim.rt.get(a.id);
  // (who fights has no breath for talk: a melee is no market, and leaves the player's own blows clear)
  const w = (d <= 3 ? 1 : Math.max(0, (CROWD_R - d) / (CROWD_R - 3))) * (rt?.target ? FIGHTS_HUSH : 1);
  h.crowd += w;
  h.crowdDx += w * dx;
  h.nearN = insertNearest(h.near, h.nearD, h.nearN, a, d);
  if (d <= STEP_R) {
    if (rt && rt.path.length > 0) h.stepN = insertNearest(h.steppers, h.stepD, h.stepN, a, d);
  }
}

/**
 * Fill `h` from the game (call a few times a second). `night` from render/daylight.ts, `wind` the gusts' strength
 * (world3d.ts windAt on the renderer's clock). Reads only: no rng, nothing saved changes.
 */
export function scanRealm(g: Game, h: Hearing, night: number, wind = 0.55): void {
  const px = g.p.x;
  const py = g.p.y;
  h.x = px;
  h.y = py;
  h.night = night;
  h.wind = wind;
  h.delve = !!g.delve;
  h.riftD = h.bossD = h.hearthD = h.postD = h.battleD = h.guestD = h.fireD = Infinity;
  h.riftDx = h.bossDx = h.hearthDx = h.postDx = h.battleDx = h.guestDx = h.fireDx = 0;
  h.crowd = h.crowdDx = 0;
  h.nearN = h.stepN = h.battleN = 0;
  h.busy = h.tax = 0;
  h.settled = h.fest = h.rain = false;
  h.guest = null;
  h.roofs = -1;
  h.eavesPan = NaN;
  h.open = -1;
  for (let i = 0; i < h.near.length; i++) h.near[i] = null;
  for (let i = 0; i < h.steppers.length; i++) h.steppers[i] = null;
  // coins changing hands at the post since the last look (counted below ground too, so coming up is no burst)
  const tax = g.s.market.taxCollected;
  if (h.taxSeen >= 0 && tax > h.taxSeen) h.tax = tax - h.taxSeen;
  h.taxSeen = tax;
  if (h.delve) return;
  h.zone = g.world.zoneAt(px, py);
  h.rain = seasonAt(g.now).def.id === 'greyrun';
  const R = g.s.rift;
  if (R.active) {
    h.riftDx = R.x - px;
    h.riftD = Math.hypot(h.riftDx, R.y - py);
  }
  const wb = activeWorldBoss(g);
  if (wb) {
    h.bossDx = wb.boss.x - px;
    h.bossD = Math.hypot(h.bossDx, wb.boss.y - py);
  }
  // the crowd, far fights, tonight's guest
  const guestId = croftGuest(g)?.id;
  for (const a of g.s.agents) {
    if (!a.online) continue;
    const dx = a.x - px;
    const dy = a.y - py;
    if (a.id === guestId) {
      h.guest = a;
      h.guestDx = dx;
      h.guestD = Math.hypot(dx, dy);
    }
    if (a.task.kind === 'fight' && (a.task.ref === CAMP_REF || a.task.ref === RAID_REF) && Math.abs(dx) < BATTLE_R && Math.abs(dy) < BATTLE_R) {
      const m = g.sim.rt.get(a.id)?.target;
      if (m && !m.dead && Math.abs(m.x - a.x) < ENGAGED && Math.abs(m.y - a.y) < ENGAGED) {
        const d = Math.hypot(dx, dy);
        if (d < BATTLE_R) {
          h.battleN++;
          if (d < h.battleD) (h.battleD = d), (h.battleDx = dx);
        }
      }
    }
    about(g, h, a, dx, dy);
  }
  // (the other players on a realm's page walk and stand in the crowd like anybody)
  for (const a of othersOf(g)) if (a.online) about(g, h, a, a.x - px, a.y - py);
  h.crowdDx = h.crowd > 0 ? h.crowdDx / h.crowd : 0;
  for (let i = 0; i < h.stepN; i++) {
    const a = h.steppers[i]!;
    h.stepKinds[i] = stepKind(g.world.tile(Math.floor(a.x), Math.floor(a.y)));
  }
  // a hearth inside the walls
  const w = g.world;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  h.settled = w.inTown(ix, iy) || w.inOutpost(ix, iy) || !!w.outpostAt(ix, iy);
  if (h.settled)
    for (const st of w.stations) {
      if (st.id === 'hearth') {
        const dx = st.bx + st.w / 2 - px;
        const d = Math.hypot(dx, st.by + st.h / 2 - py);
        if (d < h.hearthD) (h.hearthD = d), (h.hearthDx = dx);
      } else if (st.id === 'market' && !st.site) {
        h.postDx = st.bx + st.w / 2 - px;
        h.postD = Math.hypot(h.postDx, st.by + st.h / 2 - py);
      }
    }
  h.fireD = h.hearthD;
  h.fireDx = h.hearthDx;
  // the croft's cottage keeps a fire once it stands
  const c = w.croft;
  if (c && structLevel(g, 'cottage') > 0) {
    const dx = c.bx + COTTAGE.x + COTTAGE.w / 2 - px;
    const d = Math.hypot(dx, c.by + COTTAGE.y + COTTAGE.h / 2 - py);
    if (d < h.fireD) (h.fireD = d), (h.fireDx = dx);
  }
  // how busy the Trading Post is (only worth counting within earshot of it)
  if (h.postD < MARKET.far) {
    h.fest = !!festivalAt(g.now);
    h.busy = marketBusy(recentTrades(g.s.market.history, g.now, MARKET.window), h.fest);
  }
}
