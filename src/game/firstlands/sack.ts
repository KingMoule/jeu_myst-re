// The Swinging Sack (docs/design/first-lands.md §2, §5): a swing at every whole SACK.every seconds of the wall clock, its
// ring round the post. Be in the ring while it shows and a real step out of it when it lands: one more. In it when it
// lands: the run is 0. `sackAt` is the page's and the server's alike; the server alone judges (`sackTick`, by its own clock: a page sends
// no time). `places.n.fl_sack`: absent, not stepped up; else the run + 1. `places.best` (the realm's): the post's best.
import { SACK } from '../../data/firstlands';
import { BOONS } from '../../data/items';
import { dist } from '../../core/util';
import { mine, type Actor } from '../actor';
import type { LandHandler } from '../firstlands';
import type { Game } from '../game';
import { ensurePlaces } from '../places';
import { actCounts } from '../quests';
import { doneToday, landNum, markFound, markToday, setLandNum } from './common';

const ID = 'fl_sack';
/** Farther than this from the post (tiles) is off the chalk: the run ends. */
export const SACK_CHALK = 4;
/** A clean swing is this much farther from the post (tiles) than while the ring showed: toeing its edge teaches nothing. */
export const SACK_STEP = 0.5;
const EVERY = SACK.every * 1000;

/** How long the ring shows (ms) with this many clean swings behind. */
function shownMs(run: number): number {
  let s: number = SACK.shown[0][1];
  for (let i = 1; i < SACK.shown.length; i++) if (run >= SACK.shown[i][0]) s = SACK.shown[i][1];
  return s * 1000;
}

export interface SackSwing {
  /** Which swing of the wall clock, and the moment it lands (ms). */
  swing: number;
  at: number;
  /** When its ring shows (ms), whether it shows now, and how far it has filled (0 to 1). */
  from: number;
  on: boolean;
  fill: number;
}

/** The next swing at or after `wallMs`, for a run of `run`. The ring is SACK.ring tiles round the post's middle. */
export function sackAt(wallMs: number, run: number, out = {} as SackSwing): SackSwing {
  const swing = Math.ceil(wallMs / EVERY);
  const at = swing * EVERY;
  const shown = shownMs(run);
  out.swing = swing;
  out.at = at;
  out.from = at - shown;
  out.on = wallMs >= out.from;
  out.fill = out.on ? (wallMs - out.from) / shown : 0;
  return out;
}

/** The acting player's clean swings in a row; null: not stepped up. */
export function sackRun(g: Game): number | null {
  const n = landNum(g, ID);
  return n > 0 ? n - 1 : null;
}

/** What the server has seen of one player's pending swing. */
interface Watch {
  swing: number;
  /** The nearest to the post they were, in the ring, while it showed (Infinity: never in it). */
  near: number;
  /** Still in it once it had landed. */
  late: boolean;
  done: boolean;
}
const WATCH = new WeakMap<Actor, Watch>();

function postOf(g: Game): { x: number; y: number } | null {
  const list = g.world.places ?? [];
  for (let i = 0; i < list.length; i++) if (list[i].id === ID) return list[i];
  // (its chunk asleep, as just after a restart: where it stands all the same)
  return g.world.placeSpot?.(ID, true) ?? null;
}

function lightFeet(g: Game): void {
  const b = BOONS[SACK.boon];
  const list = (g.p.tonics ?? []).filter((t) => t.id !== b.id);
  list.push({ id: b.id, until: g.now + b.buff.dur });
  g.p.tonics = list;
  g.recalc();
  g.toast(`${b.name}: +${b.buff.value} evasion for ${Math.round(b.buff.dur / 60)} minutes.`, b.color);
  g.emit('equip');
}

function clean(g: Game, run: number): void {
  setLandNum(g, ID, run + 1);
  const realm = ensurePlaces(g.s);
  if (run > (realm.best?.n ?? 0)) realm.best = { n: run, name: g.p.name.slice(0, 40) };
  g.toast(`Clean. ${run} in a row.`, '#cfe0f0');
  // (a quest taken with a longer run already going counts it at the next clean swing)
  const counts = (at: number, extra: string) => run === at || (run > at && actCounts(g, 'use', ID, extra));
  if (run === SACK.boonAt) {
    if (!doneToday(g, ID)) {
      markToday(g, ID);
      lightFeet(g);
    }
  }
  if (counts(SACK.boonAt, 'clean3')) g.act('use', ID, 1, 'clean3');
  if (counts(SACK.boonAt * 2, 'clean6')) g.act('use', ID, 1, 'clean6');
  g.emit('places');
}

function miss(g: Game): void {
  setLandNum(g, ID, 1);
  g.toast('Flour, all over you. The run is back to nothing.', '#cccccc');
  g.emit('places');
}

function leave(g: Game, run: number): void {
  delete mine(g).places!.n![ID];
  WATCH.delete(g.actor);
  if (run > 0) g.toast(`You step off the chalk. The run ends at ${run}.`, '#cccccc');
  g.emit('places');
}

/** The acting player's swing, judged by where they stand at this step. */
function watch(this: Game): void {
  const n = mine(this).places?.n?.[ID];
  if (!n) return;
  const run = n - 1;
  const post = postOf(this);
  const d = post ? dist(this.p.x, this.p.y, post.x + 0.5, post.y + 0.5) : Infinity;
  if (this.delve || this.p.hp <= 0 || d > SACK_CHALK) return leave(this, run);
  const t = this.wallClock();
  let w = WATCH.get(this.actor);
  if (w && w.late && !w.done && t > w.swing * EVERY + SACK.graceMs) {
    w.done = true;
    return miss(this);
  }
  // (a swing is pending until its grace is over)
  const swing = Math.ceil((t - SACK.graceMs) / EVERY);
  const hit = swing * EVERY;
  // (a swing that had landed before they were watched is not theirs)
  if (!w) WATCH.set(this.actor, (w = { swing, near: Infinity, late: false, done: t >= hit }));
  else if (w.swing !== swing) {
    w.swing = swing;
    w.near = Infinity;
    w.late = w.done = false;
  }
  if (w.done) return;
  const inRing = d <= SACK.ring;
  if (t < hit) {
    if (inRing && t >= hit - shownMs(run)) w.near = Math.min(w.near, d);
  } else if (inRing) w.late = true;
  else {
    w.done = true;
    if (d - w.near >= SACK_STEP) clean(this, run + 1);
    else if (w.near < Infinity) this.toast('You only leaned. Stand in close, then take a real step out.', '#cccccc');
  }
}

/** Every step of the realm, on the side that judges: each stepped-up player's swing. */
export function sackTick(g: Game): void {
  g.eachPlayer(watch);
}

// act 'step'; run returns false: the swings count themselves (g.act('use', 'fl_sack', 1, 'clean3' | 'clean6'))
export const sack: LandHandler = {
  line(g, def) {
    const run = sackRun(g);
    const best = g.s.places?.best;
    const post = best ? `. Best: ${best.n}, ${best.name}` : '';
    return { text: `${run ? `${run} clean in a row` : def.hint}${post}`, spent: false };
  },
  acts: () => [{ act: 'step', label: 'Step up', cost: '', gain: `${SACK.boonAt} clean swings in a row: Light Feet (+${BOONS[SACK.boon].buff.value} evasion, ${BOONS[SACK.boon].buff.dur / 60} minutes)` }],
  run(g, _def, _act, site) {
    markFound(g, ID);
    if (sackRun(g) === null) {
      setLandNum(g, ID, 1);
      WATCH.delete(g.actor);
    }
    g.toast('Stand in close. When the ring shows, step out of it, then back.', '#cfe0f0');
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'pickup');
    return false;
  },
};
