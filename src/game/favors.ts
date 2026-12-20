import type { RNG } from '../core/rng';
import { FAVOR_LINES } from '../data/bonds';
import { levelForXp } from '../data/skills';
import { adjustBond, affinity } from './bonds';
import { refOf } from './actor';
import type { Game } from './game';
import type { Sim } from './sim';
import type { AgentState, GameState } from './state';

/**
 * Bonds 3.0 — a close friend lends the player gold when the player is running low.
 * - The offer is whispered (and toasted) and answered from the friend's profile; it lapses after a few minutes.
 * - The due time counts only time the player actually spends in the realm (offline time never counts).
 * - Repaying on time deepens the bond; running late cools it a little and earns a gentle nudge; a long-forgotten
 *   loan is eventually let go (slightly cooler still). No fees, no interest, no gold ever taken from the player.
 * Gold moves between existing purses only (no faucet, no sink).
 */

/** How fond of the player a friend must be to offer. */
export const FAVOR_MIN = 30;
/** Offer lifetime (world seconds). */
export const FAVOR_OFFER_TTL = 300;
/** Play time (seconds in the realm) before a loan is due. */
export const FAVOR_DUE = 3600;
/** World time between two offers. */
export const FAVOR_GAP = 2 * 3600;
/** Late by this much play time: the friend lets it go. */
export const FAVOR_FORGIVE = 3 * FAVOR_DUE;
export const BOND_ON_TIME = 10;
export const BOND_LATE = -6;
export const BOND_REPAID_LATE = 3;
export const BOND_FORGIVEN = -4;
const COLOR = '#ffb3d9';

/** A friend's loan to the player: offered (until `expires`), then accepted (`left` play-seconds until due). */
export interface PlayerLoan {
  from: string;
  name: string;
  /** Gold still owed (or offered, before acceptance). */
  gold: number;
  lent: number;
  /** World time the offer (or the loan) was made. */
  t: number;
  expires: number;
  accepted?: boolean;
  /** Play-seconds until due (negative once late). */
  left?: number;
  late?: boolean;
}
export interface FavorSave {
  cur?: PlayerLoan;
  /** World time of the next possible offer. */
  next: number;
  onTime?: number;
  lateCount?: number;
}

const fin = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function ensureFavor(s: GameState): FavorSave {
  const f = (s.favor ??= { next: 0 });
  if (!Number.isFinite(f.next)) f.next = 0;
  return f;
}

/** Load-time repair: impossible loans are dropped, numbers made sane. */
export function sanitizeFavors(raw: any) {
  const f = raw.favor;
  if (f === undefined) return;
  if (!f || typeof f !== 'object') return void delete raw.favor;
  const now = fin(raw.time);
  f.next = Math.min(fin(f.next), now + FAVOR_GAP);
  for (const k of ['onTime', 'lateCount']) if (f[k] !== undefined && !(fin(f[k], -1) >= 0)) delete f[k];
  const c = f.cur;
  if (c === undefined) return;
  const agents: any[] = Array.isArray(raw.agents) ? raw.agents : [];
  const from = agents.find((a) => a?.id === c?.from);
  if (!c || typeof c !== 'object' || !from || !(fin(c.gold) > 0) || (c.accepted && !Number.isFinite(c.left))) return void delete f.cur;
  c.gold = Math.ceil(c.gold);
  c.lent = fin(c.lent) >= c.gold ? c.lent : c.gold;
  c.t = Math.min(fin(c.t, now), now);
  c.expires = Math.min(fin(c.expires, now), now + FAVOR_OFFER_TTL);
  if (typeof from.name === 'string') c.name = from.name;
  if (c.accepted) c.left = Math.max(-FAVOR_FORGIVE, Math.min(c.left, FAVOR_DUE));
  else delete c.left, delete c.late;
}

export class Favors {
  /** World time of the last live update (offline jumps never count toward the due time). */
  private last = -1;

  constructor(
    private g: Game,
    private sim: Sim,
    private rng: () => RNG,
  ) {}

  get r() {
    return this.rng();
  }
  get loan(): PlayerLoan | undefined {
    return ensureFavor(this.g.s).cur;
  }

  private whisper(a: AgentState | undefined, lines: string[], vars: Record<string, string | number> = {}) {
    if (!a || this.sim.isQuiet || !a.online) return;
    let t = this.r.pick(lines);
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    this.sim.queueLine(a.name, t, this.r.range(0.5, 1.5), 'whisper');
  }

  /** Gold a friend would offer the player right now (0 if the player isn't short). */
  need(): number {
    const p = this.g.p;
    const cl = levelForXp(p.xp.combat ?? 0);
    if (p.gold >= Math.max(30, cl * 6)) return 0;
    return Math.max(50, Math.min(400, Math.round((cl * 12) / 10) * 10));
  }

  /** A close friend notices the player is short and offers a loan (answered from their profile). */
  maybeOffer(a: AgentState, force = false): boolean {
    const g = this.g;
    const f = ensureFavor(g.s);
    if (f.cur || this.sim.isQuiet || !a.online || affinity(a, refOf(g)) < FAVOR_MIN) return false;
    if (!force && (f.next > g.now || !this.r.chance(0.02))) return false;
    const gold = this.need();
    if (!(gold > 0) || a.gold < gold * 2 + 100 || a.debt) return false;
    f.cur = { from: a.id, name: a.name, gold, lent: gold, t: g.now, expires: g.now + FAVOR_OFFER_TTL };
    f.next = g.now + FAVOR_GAP;
    this.whisper(a, FAVOR_LINES.offer, { gold, mins: FAVOR_DUE / 60 });
    g.toast(`${a.name} offers to lend you ${gold}g — see their profile`, COLOR);
    g.emit('challenge');
    return true;
  }

  accept(): boolean {
    const g = this.g;
    const c = this.loan;
    const a = c && this.sim.byId(c.from);
    if (!c || !a || c.accepted || g.now > c.expires) return false;
    // the friend's purse may have changed since the offer
    const gold = Math.min(c.gold, Math.floor(a.gold - 50));
    if (!(gold >= 10)) {
      ensureFavor(g.s).cur = undefined;
      g.emit('challenge');
      return false;
    }
    a.gold -= gold;
    g.p.gold += gold;
    c.gold = c.lent = gold;
    c.accepted = true;
    c.t = g.now;
    c.left = FAVOR_DUE;
    this.last = g.now;
    this.sim.recordDeed(a, `Lent ${gold}g to ${g.p.name}.`);
    this.whisper(a, FAVOR_LINES.accepted);
    g.system(`${a.name} lent you ${gold}g. Repay it from their profile within ${FAVOR_DUE / 60} minutes of play to deepen the friendship.`, COLOR);
    g.emit('gold');
    g.emit('challenge');
    return true;
  }

  decline(): boolean {
    const c = this.loan;
    if (!c || c.accepted) return false;
    ensureFavor(this.g.s).cur = undefined;
    this.whisper(this.sim.byId(c.from), FAVOR_LINES.declined);
    this.g.emit('challenge');
    return true;
  }

  /** Pay back what the player can (all of it if they have it). Returns the gold paid. */
  repay(): number {
    const g = this.g;
    const f = ensureFavor(g.s);
    const c = f.cur;
    const a = c && this.sim.byId(c.from);
    if (!c || !a || !c.accepted) return 0;
    const pay = Math.max(0, Math.min(c.gold, Math.floor(g.p.gold)));
    if (!pay) return 0;
    g.p.gold -= pay;
    a.gold += pay;
    c.gold -= pay;
    g.emit('gold');
    g.emit('challenge');
    if (c.gold > 0) {
      g.system(`You paid ${a.name} ${pay}g (${c.gold}g still owed).`, COLOR);
      return pay;
    }
    f.cur = undefined;
    if (!c.late) {
      f.onTime = (f.onTime ?? 0) + 1;
      adjustBond(a, refOf(g), BOND_ON_TIME);
      this.sim.recordDeed(a, `${g.p.name} repaid a ${c.lent}g loan on time.`);
      this.whisper(a, FAVOR_LINES.onTime);
      g.system(`Loan from ${a.name} repaid on time. Your friendship deepens.`, COLOR);
    } else {
      f.lateCount = (f.lateCount ?? 0) + 1;
      adjustBond(a, refOf(g), BOND_REPAID_LATE);
      this.sim.recordDeed(a, `${g.p.name} repaid a ${c.lent}g loan, a little late.`);
      this.whisper(a, FAVOR_LINES.lateRepaid);
      g.system(`Loan from ${a.name} repaid.`, COLOR);
    }
    return pay;
  }

  /** Live upkeep: offers lapse; the due clock runs only while the player is here. */
  update() {
    const g = this.g;
    const f = ensureFavor(g.s);
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(30, g.now - this.last));
    this.last = g.now;
    const c = f.cur;
    if (!c) return;
    const a = this.sim.byId(c.from);
    if (!a) return this.onLeave(c.from);
    if (!c.accepted) {
      if (g.now >= c.expires) {
        f.cur = undefined;
        g.emit('challenge');
      }
      return;
    }
    c.left = fin(c.left, FAVOR_DUE) - dt;
    if (!c.late && c.left <= 0) {
      c.late = true;
      adjustBond(a, refOf(g), BOND_LATE);
      this.whisper(a, FAVOR_LINES.reminder, { gold: c.gold });
      g.toast(`Your loan from ${a.name} is due (${c.gold}g)`, COLOR);
      g.emit('challenge');
    } else if (c.left <= -FAVOR_FORGIVE) {
      f.cur = undefined;
      adjustBond(a, refOf(g), BOND_FORGIVEN);
      this.sim.recordDeed(a, `Let ${g.p.name} off a ${c.gold}g loan.`);
      this.whisper(a, FAVOR_LINES.forgive);
      g.system(`${a.name} has written off the ${c.gold}g you owed.`, COLOR);
      g.emit('challenge');
    }
  }

  /** Offline: nothing counts against the player; unanswered offers simply lapse. */
  coarseStep() {
    const g = this.g;
    this.last = -1;
    const f = ensureFavor(g.s);
    const c = f.cur;
    if (c && !c.accepted && g.now >= c.expires) f.cur = undefined;
  }

  /** The lender left the realm: the debt goes with them. */
  onLeave(id: string) {
    const f = ensureFavor(this.g.s);
    const c = f.cur;
    if (!c || c.from !== id) return;
    f.cur = undefined;
    if (c.accepted) this.g.system(`${c.name} has left the realm; the ${c.gold}g you owed is forgotten.`, COLOR);
    this.g.emit('challenge');
  }
}
