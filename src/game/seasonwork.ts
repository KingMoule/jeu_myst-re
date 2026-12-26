import {
  AGENT_LINE, BOON, BOON_AT, BUY_CAP, BUY_GOLD, CALL_REST, CROWNS_KEPT, FEST_START, GILD_MARKS, GIVE_KEEP, GIVE_MAX, GIVE_REST, LINE_FULL, LINE_GOODS,
  OWED_KEPT, PURSE_FROM, RAISE_EVERY, RAISE_LIFT, RAISE_LIFT_MAX, READY_AT, REALM_COIN_MAX, REALM_SHARE, RIBBON_MARKS, ROPE_MARKS, SEASON_GOODS,
  SHARE_MIN, SHARE_SEED, SHARE_SPAN, TELL_GIFT, TELL_WAGE, USE_HALF, WAGE_LINE_REST, WHOLE_FULL, lineOf, seasonGood, seasonWorkDef,
  type SeasonGood, type SeasonWorkDef, type WorkLine,
} from '../data/seasonwork';
import { SEASON_SAID, seasonLine } from '../data/seasonworktext';
import { MAT } from '../data/items';
import type { SkillId } from '../data/skills';
import { hash2 } from '../core/rng';
import { actorOf, isPlayerRef, mine, refOf } from './actor';
import { goodsName } from './chatter';
import type { Game, Ref } from './game';
import { countMat, removeMat } from './inventory';
import { bestAsk, placeOrder } from './market';
import { raising } from './raising';
import { seasonOn, seasonSave, type SeasonOwnWork, type SeasonRaise, type SeasonWorkSave } from './seasonsave';
import { FEST_GOAL, FEST_LEN, SEASON_LEN, seasonDef, seasonIndex } from './seasons';
import type { AgentState } from './state';
import { ensureWorks } from './works';
import { nearSeasonWork } from './worksite';

/**
 * The season's work: its rules but the crew (docs/design/works2.md 3.2 to 3.7). Every function begins with `seasonOn`: off, no
 * branch is taken and no field written. No die anywhere: `hash2` alone, so the sim's stream never moves by a roll. What the crew
 * has used up is worked out when read; `pts` and `at` are written only when goods or a raising change them.
 */

/** The work's index now: solo, as the season's festival closes; realm, at the season's turn (3.7). */
export const workIndex = (g: Game): number => seasonIndex(g.chunked ? g.now : g.now - FEST_LEN);

/** The work as it stands this moment. A fresh object: callers read it and keep nothing. */
export interface SeasonWorkView {
  idx: number;
  def: SeasonWorkDef;
  /** Points on each line now, after the crew's use (in the order of `def.lines`), and the whole's share, 0 to 1. */
  pts: [number, number, number, number];
  fill: number;
  ready: number;
  raised: number;
  /** Percent of xp in `def.skill` now (0, 3, 6, 10). */
  boon: number;
  chest: number;
  /** Who brought the last load. */
  last?: string;
  /** The raising that is on (raising.ts `raising`). */
  raise?: SeasonRaise;
  /** Solo only: game seconds until this work makes way for the next. Never set on a realm. */
  left?: number;
}

// ------------------------------------------------------------------------------------------------ fill (3.3)
const EPS = 1e-6;
const SAID_COLOR = '#e8d8a8';
const WARN_COLOR = '#ff8080';

/** The share of what was counted at `w.at` that the crew has not used yet. */
const kept = (g: Game, w: SeasonWorkSave): number => 2 ** (-Math.max(0, g.now - w.at) / USE_HALF);
const worn = (g: Game, w: SeasonWorkSave, i: number): number => w.pts[i] * kept(g, w);
const whole = (g: Game, w: SeasonWorkSave): number => (w.pts[0] + w.pts[1] + w.pts[2] + w.pts[3]) * kept(g, w);

/** Before a write: `pts` are counted anew, as of now. */
function recount(g: Game, w: SeasonWorkSave): void {
  const k = kept(g, w);
  for (let i = 0; i < 4; i++) w.pts[i] *= k;
  w.at = g.now;
}

function boonOf(total: number, raised: number): number {
  let n = 0;
  while (n < raised && n < BOON_AT.length && total >= BOON_AT[n] * WHOLE_FULL - EPS) n++;
  return n ? BOON[n - 1] : 0;
}

/** A line of the realm's own, to every player in the game (nobody is told during a catch-up). */
function tellAll(g: Game, text: string): void {
  if (!g.sim.isAway) g.eachPlayer(() => g.system(text, SAID_COLOR));
}

/** A stage the whole has reached waits for the crew, whatever the goods do next; `who` brought the load. */
function readyUp(g: Game, w: SeasonWorkSave, who: string | undefined): void {
  const total = whole(g, w);
  let stage = 0;
  while (stage < READY_AT.length && total >= READY_AT[stage] * WHOLE_FULL - EPS) stage++;
  if (stage <= w.ready) return;
  w.ready = stage;
  if (stage === 3 && who) w.by = who;
  tellAll(g, SEASON_SAID.ready(seasonWorkDef(w.idx), stage, who));
}

/** The work that stands, or null (off, or not begun yet). Used by the renderer each frame: no allocation when null. */
export function seasonWork(g: Game): SeasonWorkView | null {
  const w = seasonSave(g);
  if (!w) return null;
  const k = kept(g, w);
  const total = whole(g, w);
  const view: SeasonWorkView = {
    idx: w.idx,
    def: seasonWorkDef(w.idx),
    pts: [w.pts[0] * k, w.pts[1] * k, w.pts[2] * k, w.pts[3] * k],
    fill: total / WHOLE_FULL,
    ready: w.ready,
    raised: w.raised,
    boon: boonOf(total, w.raised),
    chest: w.chest,
    last: w.last,
    raise: raising(g) ?? undefined,
  };
  if (!g.chunked) view.left = Math.max(0, (w.idx + 1) * SEASON_LEN + FEST_LEN - g.now);
  return view;
}

// ------------------------------------------------------------------------------------------------ goods
/**
 * Up to `n` of `mat` from a bag onto its line: only what fits is taken, whole units; the bag is emptied here, `ledgerGoods('out',
 * 'season', …)` written, `last` (and `by`) set, a stage made ready told. For the acting player (`'player'`) one mark a point.
 * Emits 'works' ('season') and, for the player's bags, 'inv'. Returns the units taken.
 */
export function giveGoods(g: Game, who: 'player' | AgentState, mat: string, n: number): number {
  if (!seasonOn(g)) return 0;
  const w = seasonSave(g);
  if (!w) return 0;
  const i = lineOf(seasonWorkDef(w.idx), mat);
  if (i < 0) return 0;
  const pts = seasonGood(mat)!.pts;
  const have = who === 'player' ? countMat(g.p.inv, mat) : who.bag[mat] ?? 0;
  const k = Math.min(Math.floor(n), have, Math.floor((LINE_FULL - worn(g, w, i) + EPS) / pts));
  if (!(k > 0)) return 0;
  if (who === 'player') removeMat(g.p.inv, mat, k);
  else if ((who.bag[mat] -= k) <= 0) delete who.bag[mat];
  g.ledgerGoods('out', 'season', mat, k);
  recount(g, w);
  w.pts[i] = Math.min(LINE_FULL, w.pts[i] + k * pts);
  const name = (who === 'player' ? g.p.name : who.name).slice(0, 24);
  w.last = name;
  readyUp(g, w, name);
  if (who === 'player') {
    addMarks(g, refOf(g), k * pts);
    g.emit('inv');
  }
  g.emit('works', 'season');
  return k;
}

/** What "Give what you can spare" would take from the acting player's bags now: raw goods of tiers 1 and 2 with room on their line, most first. `pts`: what those `n` are worth. */
export function spareGoods(g: Game): { mat: string; n: number; pts: number }[] {
  if (!seasonOn(g)) return [];
  const w = seasonSave(g);
  if (!w) return [];
  const def = seasonWorkDef(w.idx);
  const held: { good: SeasonGood; i: number; have: number }[] = [];
  for (const good of SEASON_GOODS) {
    if (good.made || good.tier > 2) continue;
    const i = def.lines.indexOf(good.line);
    const have = i < 0 ? 0 : countMat(g.p.inv, good.id);
    if (have > 0) held.push({ good, i, have });
  }
  held.sort((a, b) => b.have - a.have);
  const room = def.lines.map((_, i) => LINE_FULL - worn(g, w, i));
  const out: { mat: string; n: number; pts: number }[] = [];
  for (const { good, i, have } of held) {
    const n = Math.min(have, Math.floor((room[i] + EPS) / good.pts));
    if (n <= 0) continue;
    room[i] -= n * good.pts;
    out.push({ mat: good.id, n, pts: n * good.pts });
  }
  return out.sort((a, b) => b.n - a.n);
}

/** May the acting player hand goods in here and now? A toast says why not. */
function canHandIn(g: Game): boolean {
  if (!nearSeasonWork(g)) return (g.toast("Goods are handed in at the Mason's Yard, or by the work itself.", WARN_COLOR), false);
  if (!seasonSave(g)) return (g.toast('Nothing is staked out yet.', WARN_COLOR), false);
  return true;
}

/** Op: gives all of `spareGoods`. Returns the marks earned (0: nothing done, and a toast said why). In reach: worksite.ts `nearSeasonWork`, asked here too. */
export function giveSeason(g: Game): number {
  if (!seasonOn(g) || !canHandIn(g)) return 0;
  let marks = 0;
  for (const s of spareGoods(g)) marks += giveGoods(g, 'player', s.mat, s.n) * seasonGood(s.mat)!.pts;
  if (!marks) g.toast('You carry nothing to spare that the work has room for.', WARN_COLOR);
  return marks;
}

/** Op: gives up to `n` of one good (any tier, raw or made). Returns the units taken, as `giveSeason`. */
export function giveSeasonGood(g: Game, mat: string, n: number): number {
  if (!seasonOn(g) || !canHandIn(g)) return 0;
  const def = seasonWorkDef(seasonSave(g)!.idx);
  if (lineOf(def, mat) < 0) return (g.toast(`The ${def.name} does not take that.`, WARN_COLOR), 0);
  if (!countMat(g.p.inv, mat)) return (g.toast(`You carry no ${MAT[mat].name}.`, WARN_COLOR), 0);
  const k = giveGoods(g, 'player', mat, n);
  if (!k) g.toast(`The ${def.name} has no room for that now.`, WARN_COLOR);
  return k;
}

/** Gold of an adventurer into the chest, whole coins: ledger `out.season`. Returns what was paid. */
export function payChest(g: Game, a: AgentState, gold: number): number {
  if (!seasonOn(g)) return 0;
  const w = seasonSave(g);
  const paid = Math.floor(Math.min(gold, a.gold));
  if (!w || !(paid > 0)) return 0;
  a.gold -= paid;
  w.chest += paid;
  g.ledger('out', 'season', paid);
  g.emit('works', 'season');
  return paid;
}

/** Hook of both `addXp` (game.ts, sim.ts), thousands of times a minute: the factor on xp in `skill`. Keep it cheap (skill first, then the switch). */
export function seasonXp(g: Game, skill: SkillId): number {
  const w = g.s.works?.season;
  if (!w || !w.raised || seasonWorkDef(w.idx).skill !== skill || !seasonOn(g)) return 1;
  return 1 + boonOf(whole(g, w), w.raised) / 100;
}

// ------------------------------------------------------------------------------------------------ adventurers (3.6)
/** A line's goods as adventurers reach for them: lowest tier first, raw before made. */
const LINE_ORDER = {} as Record<WorkLine, string[]>;
for (const line of Object.keys(LINE_GOODS) as WorkLine[])
  LINE_ORDER[line] = SEASON_GOODS.filter((x) => x.line === line)
    .sort((a, b) => a.tier - b.tier || Number(a.made) - Number(b.made))
    .map((x) => x.id);

/** Runtime only, never saved: when each may give again, the next wage line, and the works that ended (for the Chronicle). */
interface Runtime {
  rest: Map<string, number>;
  wageAt: number;
  ended: { t: number; text: string }[];
}
const RUNTIME = new WeakMap<Game, Runtime>();
function runtime(g: Game): Runtime {
  let r = RUNTIME.get(g);
  if (!r) RUNTIME.set(g, (r = { rest: new Map(), wageAt: 0, ended: [] }));
  return r;
}

/** The emptiest line among those still in the mask `left`, if it is under AGENT_LINE; -1: none. */
function emptiest(g: Game, w: SeasonWorkSave, left: number): number {
  let best = -1;
  for (let i = 0; i < 4; i++) if (left & (1 << i) && (best < 0 || w.pts[i] < w.pts[best])) best = i;
  return best >= 0 && worn(g, w, best) < AGENT_LINE * LINE_FULL - EPS ? best : -1;
}
/** Whole units of `mat` an adventurer may put on line `i` without passing AGENT_LINE. */
const agentRoom = (g: Game, w: SeasonWorkSave, i: number, mat: string): number => Math.floor((AGENT_LINE * LINE_FULL - worn(g, w, i) + EPS) / seasonGood(mat)!.pts);

/** Buys up to `want` of `mat` off the book at no more than BUY_CAP x base. Returns what came into the bag. */
function buyFor(g: Game, a: AgentState, mat: string, want: number): number {
  const m = g.s.market;
  const cap = MAT[mat].baseValue * BUY_CAP;
  let bought = 0;
  for (let ask = bestAsk(m, mat, a.id); bought < want && ask && ask.price <= cap; ask = bestAsk(m, mat, a.id)) {
    const price = ask.price;
    const q = Math.min(want - bought, ask.qty, Math.floor(a.gold / price));
    if (q <= 0) break;
    a.gold -= price * q;
    const f = placeOrder(m, g.settlement, g.now, a.id, 'buy', mat, price, q, false);
    if (!f) break;
    bought += f;
  }
  return Math.min(bought, a.bag[mat] ?? 0);
}

/** The good they give from their bag, or buy (`buy`), onto the emptiest line that can take one. */
function agentGoods(g: Game, a: AgentState, w: SeasonWorkSave, buy: boolean): { mat: string; n: number } | null {
  const def = seasonWorkDef(w.idx);
  const max = g.chunked ? GIVE_MAX.realm : GIVE_MAX.solo;
  for (let left = 15, i = emptiest(g, w, left); i >= 0; left &= ~(1 << i), i = emptiest(g, w, left)) {
    for (const mat of LINE_ORDER[def.lines[i]]) {
      let n: number;
      if (buy) {
        const ask = bestAsk(g.s.market, mat, a.id);
        if (!ask || ask.price > MAT[mat].baseValue * BUY_CAP) continue;
        n = buyFor(g, a, mat, Math.min(max, agentRoom(g, w, i, mat)));
      } else {
        const have = a.bag[mat] ?? 0;
        if (have <= GIVE_KEEP) continue;
        n = Math.min(max, Math.floor((have - GIVE_KEEP) / 2), agentRoom(g, w, i, mat));
      }
      if (n > 0 && (n = giveGoods(g, a, mat, n))) return { mat, n };
    }
  }
  return null;
}

/** A good in a chat line, without its count ("Pine Logs"). */
const goodSaid = (mat: string, n: number): string => (n === 1 ? MAT[mat].name : goodsName(mat, n).replace(/^\d+ /, ''));

/** Hook of Sim.tradeAtPost, live and coarse, solo and realm (3.6): goods, or buy, then coin. `say`: their line in chat, null when nobody hears. */
export function seasonGive(g: Game, a: AgentState, say: ((text: string) => void) | null): void {
  if (!seasonOn(g)) return;
  const w = seasonSave(g);
  if (!w) return;
  const rt = runtime(g);
  if (g.now < (rt.rest.get(a.id) ?? 0)) return;
  let gift = agentGoods(g, a, w, false);
  let bought = false;
  if (!gift && a.gold >= BUY_GOLD) bought = !!(gift = agentGoods(g, a, w, true));
  const id = Number(a.id.slice(1)) || 0;
  let paid = 0;
  if (a.gold > PURSE_FROM) {
    let gold = (a.gold - PURSE_FROM) * (SHARE_MIN + SHARE_SPAN * hash2(id, 0, SHARE_SEED));
    if (g.chunked) gold = Math.min(gold * REALM_SHARE, REALM_COIN_MAX);
    paid = payChest(g, a, gold);
  }
  if (!gift && !paid) return;
  rt.rest.set(a.id, g.now + GIVE_REST);
  if (!say) return;
  // (one line a visit; the wage is the rarer news)
  const work = seasonWorkDef(w.idx).name;
  const pick = id + Math.floor(g.now);
  if (paid >= (g.chunked ? TELL_WAGE.realm : TELL_WAGE.solo) && (g.chunked || g.now >= rt.wageAt)) {
    rt.wageAt = g.now + WAGE_LINE_REST;
    say(seasonLine('wage', pick, { gold: paid, work }));
  } else if (gift && (bought || gift.n >= (g.chunked ? TELL_GIFT.realm : TELL_GIFT.solo)))
    say(seasonLine(bought ? 'bought' : 'gave', pick, { n: gift.n, good: goodSaid(gift.mat, gift.n), work }));
}

// ------------------------------------------------------------------------------------------------ the player's marks (3.5)
/** Where the acting player's own part is kept (solo: the realm's `works.own`). */
function ownWorks(g: Game): { own?: SeasonOwnWork } {
  const m = mine(g);
  return m === g.s ? g.s.works ?? ensureWorks(g.s) : (m.works ??= { mine: {} });
}

/** The acting player's ribbon on the work their marks are on: earned, then gilded if that work was crowned. Once each. */
function settle(g: Game, own: SeasonOwnWork): void {
  const season = seasonDef(own.idx);
  const tell = (text: string) => (g.system(text, SAID_COLOR), g.toast(text, SAID_COLOR));
  if (own.marks >= RIBBON_MARKS && !own.ribbon) {
    own.ribbon = 1;
    (own.ribbons[season.id] ??= [0, 0])[0]++;
    tell(SEASON_SAID.ribbon(season.name));
  }
  if (own.ribbon === 1 && own.marks >= GILD_MARKS && g.s.works?.crowns?.includes(own.idx)) {
    own.ribbon = 2;
    (own.ribbons[season.id] ??= [1, 0])[1]++;
    tell(SEASON_SAID.gilded(season.name));
  }
}

/** `n` marks on the work `idx` for the acting player; marks on another work are settled and start again. */
function credit(g: Game, idx: number, n: number): void {
  const at = ownWorks(g);
  let own = at.own;
  if (!own) own = at.own = { idx, marks: 0, ribbons: {} };
  else if (own.idx !== idx) {
    settle(g, own);
    own.idx = idx;
    own.marks = 0;
    delete own.ribbon;
  }
  own.marks += n;
  settle(g, own);
}

/** What the realm owes the acting player for names left down, oldest work first. */
function payOwed(g: Game): void {
  const works = g.s.works;
  const list = works?.owed;
  if (!list) return;
  const ref = refOf(g);
  for (;;) {
    let k = -1;
    for (let i = 0; i < list.length; i++) if (list[i][0] === ref && (k < 0 || list[i][1] < list[k][1])) k = i;
    if (k < 0) break;
    const [, idx, n] = list.splice(k, 1)[0];
    credit(g, idx, n);
  }
  if (!list.length) delete works.owed;
}

/** The tick's part for one player, run as them. */
function settlePlayer(this: Game): void {
  payOwed(this);
  const m = mine(this);
  const own = m === this.s ? this.s.works?.own : m.works?.own;
  if (own) settle(this, own);
}

/** `n` marks for a player, in the game or gone (then `WorksSave.owed`, paid by the tick as they are back). Settles ribbon and gilding. */
export function addMarks(g: Game, ref: Ref, n: number): void {
  if (!seasonOn(g)) return;
  const w = seasonSave(g);
  const k = Math.floor(n);
  if (!w || !(k > 0) || !isPlayerRef(ref)) return;
  const pa = actorOf(g, ref);
  if (pa) {
    g.withActor(pa, () => (payOwed(g), credit(g, w.idx, k)));
    return;
  }
  const list = (g.s.works!.owed ??= []);
  const row = list.find((r) => r[0] === ref && r[1] === w.idx);
  if (row) row[2] += k;
  else list.push([ref, w.idx, k]);
  if (list.length > OWED_KEPT) list.shift();
}

/** The work stands at stage `to`: the crown is written in `crowns`, and the players are told. Returns true when it is crowned by this. */
function goUp(g: Game, w: SeasonWorkSave, to: number): boolean {
  const was = w.raised;
  if (to <= was) return false;
  w.raised = to;
  const def = seasonWorkDef(w.idx);
  const crowned = to === 3;
  if (crowned) {
    const works = g.s.works!;
    if (!works.crowns?.includes(w.idx)) works.crowns = [...(works.crowns ?? []), w.idx].slice(-CROWNS_KEPT);
  }
  tellAll(g, crowned ? SEASON_SAID.crowned(def, w.by) : SEASON_SAID.raised(def, to));
  return crowned;
}

/**
 * The turn (3.7): stages whose goods are all in go up with it, no crew needed. A name that was down has its marks either way: no
 * Dusk is left on this work for it, and the window promised them.
 */
function raiseAtTurn(g: Game, w: SeasonWorkSave): void {
  const names = w.called ?? [];
  delete w.called;
  const up = w.ready > w.raised;
  if (up) goUp(g, w, w.ready);
  payRopes(g, names, up ? SEASON_SAID.rope(names.length - 1, ROPE_MARKS) : SEASON_SAID.called(ROPE_MARKS));
}

/** ROPE_MARKS to each of `refs`, and the word `said` of it to those in the game. */
function payRopes(g: Game, refs: readonly Ref[], said: string): void {
  for (const ref of refs) {
    const pa = actorOf(g, ref);
    if (pa) g.withActor(pa, () => g.system(said, SAID_COLOR));
    addMarks(g, ref, ROPE_MARKS);
  }
}

/**
 * The end of a raising (3.4), solo and realm: one stage goes up (a second that was ready too is due next), each line +RAISE_LIFT but never
 * lifted above RAISE_LIFT_MAX, ROPE_MARKS to every ref in `raise.ropes`, `raise` removed; the crown is written in `crowns` and ribbons gilded; system lines. (The chest was spent as it
 * began: raising.ts `beginRaising`. What the crew says and `recordDeed`: raising.ts, before it calls this.)
 */
export function endRaising(g: Game): void {
  if (!seasonOn(g)) return;
  const w = seasonSave(g);
  const raise = w?.raise;
  if (!w || !raise) return;
  delete w.raise;
  recount(g, w);
  const crowned = goUp(g, w, Math.min(w.ready, w.raised + 1));
  // (goods for two stages were given: the crew comes again on the realm's next Dusk, or solo once it has rested)
  const more = w.ready > w.raised;
  if (more) w.next = Math.min(w.next, g.chunked ? g.now : w.lastRaise + CALL_REST);
  for (let i = 0; i < 4; i++) if (w.pts[i] < RAISE_LIFT_MAX) w.pts[i] = Math.min(RAISE_LIFT_MAX, w.pts[i] + RAISE_LIFT);
  payRopes(g, raise.ropes, SEASON_SAID.rope(raise.crew.length + raise.ropes.length - 1, ROPE_MARKS));
  // (the lift may bring the whole to the next stage, where hands have filled it high)
  const had = w.ready;
  readyUp(g, w, w.last);
  if (more && w.ready === had) tellAll(g, SEASON_SAID.ready(seasonWorkDef(w.idx), w.raised + 1));
  if (crowned && !g.sim.isAway) g.eachPlayer(settlePlayer);
  g.emit('works', 'season');
}

const NO_RIBBONS: Readonly<Record<string, [number, number]>> = Object.freeze({});

/** The acting player's own part in the work that stands: `ribbon` 0 none, 1 earned, 2 gilded; `down`: their name is down for Dusk or they hold a rope. */
export function mySeasonWork(g: Game): { marks: number; ribbon: 0 | 1 | 2; ribbons: Readonly<Record<string, [number, number]>>; down: boolean } {
  const w = seasonSave(g);
  if (!w) return { marks: 0, ribbon: 0, ribbons: NO_RIBBONS, down: false };
  const m = mine(g);
  const own = m === g.s ? g.s.works?.own : m.works?.own;
  const here = own?.idx === w.idx ? own : undefined;
  const ref = refOf(g);
  return {
    marks: here?.marks ?? 0,
    ribbon: here?.ribbon ?? 0,
    ribbons: own?.ribbons ?? NO_RIBBONS,
    down: !!(w.called?.includes(ref) || w.raise?.ropes.includes(ref)),
  };
}

// ------------------------------------------------------------------------------------------------ begin, turn (3.7)
/** The work of index `idx` is staked out, in the place of the one before (its chest and marks go with it). */
function begin(g: Game, idx: number): void {
  const works = g.s.works ?? ensureWorks(g.s);
  const old = works.season;
  if (old && old.idx < idx) {
    raiseAtTurn(g, old);
    const ended = runtime(g).ended;
    ended.push({ t: g.now, text: SEASON_SAID.story(seasonWorkDef(old.idx), !!works.crowns?.includes(old.idx), old.by) });
    if (ended.length > 4) ended.shift();
  }
  // solo: what the festival left goes to the first stakes
  const fest = g.chunked ? undefined : g.s.season?.fest;
  const carried = !!fest && fest.idx === idx && (!!fest.ok || (!fest.done && fest.pts >= FEST_GOAL));
  const p = carried ? FEST_START * LINE_FULL : 0;
  works.season = { idx, at: g.now, pts: [p, p, p, p], ready: carried ? 1 : 0, raised: 0, chest: 0, next: g.now + RAISE_EVERY, lastRaise: 0 };
  tellAll(g, SEASON_SAID.begun(seasonWorkDef(idx), g.chunked, carried));
  g.emit('works', 'season');
}

/**
 * Hook of Sim.boardTick (every 5 s, solo and realm) and of `catchUp`'s coarse step (`absent`), just before `raisingTick`: begins the first
 * work, turns to the next (3.7), settles ribbons and what is owed for every player in the game.
 */
export function seasonWorkTick(g: Game, absent: boolean): void {
  if (!seasonOn(g)) return;
  const idx = workIndex(g);
  const w = g.s.works?.season;
  if (!w || w.idx !== idx) {
    // (the turn waits for a crew at work to finish; one whose time is over ends first)
    if (w?.raise && g.now >= w.raise.until) endRaising(g);
    if (!w?.raise) begin(g, idx);
  }
  if (!absent) g.eachPlayer(settlePlayer);
}

/** Hook of the Chronicle: rows on what ended after `since` (the work before: data `SEASON_SAID.story`). */
export function seasonWorkStories(g: Game, since: number): string[] {
  if (!seasonOn(g)) return [];
  return RUNTIME.get(g)?.ended.filter((e) => e.t > since).map((e) => e.text) ?? [];
}

/** The def of the work that should stand now, whether or not it was begun. */
export const currentWorkDef = (g: Game): SeasonWorkDef => seasonWorkDef(workIndex(g));
