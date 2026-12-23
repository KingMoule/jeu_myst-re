import type { RNG } from '../core/rng';
import { CHALLENGE_LEFT, CONTEST_LEFT, CONTEST_OFF, TIE_LINES } from '../data/bonds';
import { levelForXp, type SkillId } from '../data/skills';
import { FRIEND, GRUDGE, adjustBond, affinity } from './bonds';
import { mine, refOf, type Actor, type PlayerWorld } from './actor';
import { Favors } from './favors';
import type { Game } from './game';
import type { Sim } from './sim';
import type { AgentDebt, AgentState, DuelRecord, PlayerChallenge, RivalrySave } from './state';

/**
 * Bonds 2.0 — what relationships make people DO:
 * - rivals settle grudges with a challenge (a sparring bout or a gathering race), a small wager changes hands;
 * - friends lend gold toward a goal; loans are repaid from earnings, or forgiven / turned sour when long overdue;
 * - a rival may challenge the player to a short hunting contest (optional, never punishing; voided by absence).
 * All gold moves between existing purses (no faucet, no sink): the money supply is unchanged.
 */

export const DUEL_COOLDOWN = 4 * 3600;
export const DUEL_CAP = 5;
export const LOAN_DUE = 2 * 86400;
export const LOAN_COOLDOWN = 12 * 3600;
/** Player contests: offer lifetime, contest length, and the gap between two offers. */
export const OFFER_TTL = 300;
export const CONTEST_LEN = 1800;
export const PLAYER_CHALLENGE_GAP = 3 * 3600;

const GATHER: SkillId[] = ['logging', 'mining', 'fishing', 'herbalism'];
const KIND_NAME = { spar: 'a sparring bout', race: 'a gathering race', hunt: 'a hunting contest' } as const;
const fin = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** The contests of the player whose world this is (solo: the GameState). */
export function ensureRivalry(w: Pick<PlayerWorld, 'rivalry'>): RivalrySave {
  const r = (w.rivalry ??= { next: 0 });
  if (!Number.isFinite(r.next)) r.next = 0;
  return r;
}

/** Load-time repair: drop malformed debts/duels, loans to departed adventurers and impossible challenges. */
export function sanitizeTies(raw: any) {
  const agents: any[] = Array.isArray(raw.agents) ? raw.agents : [];
  const ids = new Set(agents.map((a) => a?.id));
  const now = fin(raw.time);
  for (const a of agents) {
    const d = a.debt;
    if (d !== undefined && (!d || typeof d !== 'object' || !ids.has(d.to) || d.to === a.id || !(d.gold > 0) || !Number.isFinite(d.gold))) delete a.debt;
    else if (d) {
      d.gold = Math.ceil(d.gold);
      d.lent = Number.isFinite(d.lent) && d.lent >= d.gold ? d.lent : d.gold;
      d.t = Number.isFinite(d.t) ? Math.min(d.t, now) : now;
    }
    if (a.duels !== undefined) {
      if (!Array.isArray(a.duels)) delete a.duels;
      else
        a.duels = a.duels
          .filter((x: any) => x && typeof x === 'object' && Number.isFinite(x.t) && typeof x.vs === 'string' && typeof x.name === 'string' && x.kind in KIND_NAME && [1, 0, -1].includes(x.res))
          .map((x: any) => ({ ...x, wager: Math.max(0, fin(x.wager)) }))
          .slice(-DUEL_CAP);
    }
    for (const k of ['duelAt', 'loanAt']) if (a[k] !== undefined && !Number.isFinite(a[k])) delete a[k];
    // a cooldown saved far in the future (clock trouble, hand edits) would bench this adventurer for good
    if (a.duelAt !== undefined) a.duelAt = Math.min(a.duelAt, now + DUEL_COOLDOWN * 1.4);
    if (a.loanAt !== undefined) a.loanAt = Math.min(a.loanAt, now + LOAN_COOLDOWN);
  }
  const r = raw.rivalry;
  if (r === undefined) return;
  if (!r || typeof r !== 'object') return void delete raw.rivalry;
  if (!Number.isFinite(r.next)) r.next = 0;
  r.next = Math.min(r.next, now + PLAYER_CHALLENGE_GAP);
  const c = r.cur;
  if (c !== undefined && (!c || typeof c !== 'object' || !ids.has(c.from) || !Number.isFinite(c.expires) || !(fin(c.wager, -1) >= 0) || (c.start !== undefined && ![c.start, c.until, c.baseP, c.baseA].every(Number.isFinite))))
    delete r.cur;
  else if (c) {
    // whole coins only, the rival's real name, and an offer / contest that can actually end
    c.wager = Math.floor(c.wager);
    const from = agents.find((x) => x?.id === c.from);
    if (typeof from?.name === 'string') c.name = from.name;
    c.expires = Math.min(c.expires, now + OFFER_TTL);
    if (c.start !== undefined) {
      c.start = Math.min(c.start, now);
      c.until = Math.min(c.until, c.start + CONTEST_LEN);
    }
  }
}

function wagerFor(a: number, b: number): number {
  const w = Math.round(Math.min(a, b) * 0.05);
  return w < 10 ? 0 : Math.min(200, w);
}

export class Ties {
  /** Bonds 3.0: close friends lending the player gold (favors.ts). */
  favors: Favors;

  constructor(
    private g: Game,
    private sim: Sim,
    private r: RNG,
  ) {
    this.favors = new Favors(g, sim, () => this.r);
  }

  private say(from: AgentState, lines: string[], vars: Record<string, string | number>, delay: [number, number] = [2, 6], kind: 'world' | 'whisper' = 'world') {
    if (this.sim.isQuiet || !from.online) return;
    const drawn = this.r.pick(lines);
    let t = this.sim.chatter.words.pick(lines) ?? drawn;
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    this.sim.queueLine(from.name, t, this.r.range(delay[0], delay[1]), kind, kind === 'whisper' ? refOf(this.g) : undefined);
  }

  private remember(a: AgentState, d: DuelRecord) {
    const l = (a.duels ??= []);
    l.push(d);
    if (l.length > DUEL_CAP) l.splice(0, l.length - DUEL_CAP);
  }

  // ------------------------------------------------------------ challenges between rivals
  /** A rival this adventurer could challenge right now (both free of cooldowns; online unless `anyone`). */
  rivalToChallenge(a: AgentState, anyone = false): AgentState | null {
    const now = this.g.now;
    if ((a.duelAt ?? 0) > now) return null;
    for (const b of this.sim.bonds.grudgesOf(a)) if ((anyone || b.online) && (b.duelAt ?? 0) <= now) return b;
    return null;
  }

  /** Two rivals settle it: a sparring bout (combat) or a gathering race. Returns the winner (null on a draw). */
  duel(a: AgentState, b: AgentState, kind?: 'spar' | 'race'): AgentState | null {
    const g = this.g;
    const now = g.now;
    kind ??= this.r.chance(0.6) ? 'spar' : 'race';
    const power = (x: AgentState) => {
      if (kind === 'spar') {
        const st = this.sim.stats(x);
        return Math.sqrt(Math.max(1, (st.dmg / Math.max(0.2, st.atkInterval)) * (st.maxHp + st.armor * 4)));
      }
      return Math.max(...GATHER.map((s) => levelForXp(x.xp[s] ?? 0))) + 5;
    };
    const sa = fin(power(a), 1) * this.r.range(0.75, 1.25);
    const sb = fin(power(b), 1) * this.r.range(0.75, 1.25);
    const margin = Math.abs(sa - sb) / Math.max(sa, sb, 1e-6);
    const wager = wagerFor(a.gold, b.gold);
    a.duelAt = b.duelAt = now + DUEL_COOLDOWN * this.r.range(0.8, 1.4);
    const what = KIND_NAME[kind];
    this.say(a, TIE_LINES.challenge, { f: b.name, what, stake: wager ? ` for ${wager}g` : '' }, [1, 3]);
    this.say(b, TIE_LINES.accept, { f: a.name }, [5, 9]);
    if (margin < 0.015) {
      // dead even: the grudge cools, no gold moves
      this.sim.bonds.mutual(a, b, 10);
      for (const [x, y] of [[a, b], [b, a]] as const) {
        this.remember(x, { t: now, vs: y.id, name: y.name, kind, res: 0, wager: 0 });
        this.sim.recordDeed(x, `Fought ${y.name} to a draw in ${what}.`);
      }
      this.say(a, TIE_LINES.close, { f: b.name }, [14, 20]);
      return null;
    }
    const [w, l] = sa > sb ? [a, b] : [b, a];
    const paid = Math.max(0, Math.min(wager, Math.floor(l.gold)));
    l.gold -= paid;
    w.gold += paid;
    if (margin < 0.15) this.sim.bonds.mutual(w, l, 8); // a close fight earns respect
    else {
      adjustBond(l, w.id, -4);
      adjustBond(w, l.id, 3);
    }
    this.remember(w, { t: now, vs: l.id, name: l.name, kind, res: 1, wager: paid });
    this.remember(l, { t: now, vs: w.id, name: w.name, kind, res: -1, wager: paid });
    this.sim.recordDeed(w, `Bested ${l.name} in ${what}${paid ? ` (+${paid}g)` : ''}.`);
    this.sim.recordDeed(l, `Lost ${what} to ${w.name}${paid ? ` (−${paid}g)` : ''}.`);
    const gold = paid ? `${paid}g` : 'bragging rights';
    if (margin < 0.15) this.say(w, TIE_LINES.close, { f: l.name }, [14, 20]);
    else {
      this.say(w, TIE_LINES.win, { f: l.name, gold }, [14, 20]);
      if (this.r.chance(0.7)) this.say(l, TIE_LINES.lose, { f: w.name }, [21, 30]);
    }
    if (paid >= 25 && w.online) this.sim.queueLine('', `⚔ ${w.name} bested ${l.name} in ${what} and pocketed ${paid}g.`, this.r.range(11, 13), 'event');
    return w;
  }

  // ------------------------------------------------------------ loans between friends
  /** A friend who would lend `need` gold to `a` (online only when live). */
  lenderFor(a: AgentState, need: number, live: boolean): AgentState | null {
    for (const f of this.sim.bonds.friendsOf(a)) {
      if (live && !f.online) continue;
      if (affinity(f, a.id) < FRIEND / 2 || f.debt?.to === a.id || f.gold < need * 2 + 100) continue;
      return f;
    }
    return null;
  }

  /** What this adventurer would borrow right now: the rest of a nearly-saved gear goal, or a stake when broke. */
  loanNeed(a: AgentState): number {
    const gl = a.goal;
    if (gl?.kind === 'gear') {
      const cost = fin(gl.gold);
      const need = Math.ceil(cost - a.gold);
      if (need > 0 && a.gold >= cost * 0.5) return need;
    }
    const cl = levelForXp(a.xp.combat ?? 0);
    if (a.gold < 25 && cl >= 5) return Math.max(60, Math.min(400, Math.round(cl * 8)));
    return 0;
  }

  /** Short on gold (a goal almost saved, or broke): borrow from a friend. */
  maybeBorrow(a: AgentState, live: boolean, force = false): boolean {
    const now = this.g.now;
    if (a.debt || (a.loanAt ?? 0) > now) return false;
    const need = this.loanNeed(a);
    if (need <= 0) return false;
    if (!force && !this.r.chance(live ? 0.05 : 0.3)) return false;
    const f = this.lenderFor(a, need, live);
    a.loanAt = now + LOAN_COOLDOWN;
    if (!f) return false;
    f.gold -= need;
    a.gold += need;
    a.debt = { to: f.id, gold: need, lent: need, t: now };
    this.sim.recordDeed(a, `Borrowed ${need}g from ${f.name}.`);
    this.sim.recordDeed(f, `Lent ${need}g to ${a.name}.`);
    this.say(a, TIE_LINES.borrow, { f: f.name, gold: need }, [2, 6]);
    return true;
  }

  /** Repay from earnings, or let the lender forgive / write off a long-overdue loan. */
  debtTick(a: AgentState, live: boolean, force = false) {
    const d = a.debt;
    if (!d) return;
    const lender = this.sim.byId(d.to);
    if (!lender || !(d.gold > 0) || !Number.isFinite(d.gold)) return void delete a.debt;
    const now = this.g.now;
    if (now - d.t > LOAN_DUE) return this.overdue(a, lender, d);
    if (a.gold < 60 || (!force && !this.r.chance(live ? 0.05 : 0.3))) return;
    const pay = Math.min(d.gold, Math.floor((a.gold - 40) * 0.3));
    if (pay < 1) return;
    a.gold -= pay;
    lender.gold += pay;
    d.gold -= pay;
    if (d.gold > 0) return;
    delete a.debt;
    this.sim.bonds.mutual(a, lender, 4);
    this.sim.recordDeed(a, `Paid back ${lender.name} in full (${d.lent}g).`);
    this.say(a, TIE_LINES.repaid, { f: lender.name, gold: d.lent }, [2, 6]);
  }

  private overdue(a: AgentState, lender: AgentState, d: AgentDebt) {
    delete a.debt;
    if (affinity(lender, a.id) >= 50 || this.r.chance(0.35)) {
      adjustBond(a, lender.id, 10);
      this.sim.recordDeed(lender, `Forgave ${a.name} a ${d.gold}g debt.`);
      this.sim.recordDeed(a, `${lender.name} forgave the ${d.gold}g still owed.`);
      this.say(lender, TIE_LINES.forgive, { f: a.name }, [2, 6]);
    } else {
      this.sim.bonds.mutual(a, lender, -18);
      this.sim.recordDeed(lender, `Wrote off ${a.name}'s unpaid ${d.gold}g debt.`);
      this.say(lender, TIE_LINES.sour, { f: a.name }, [2, 6]);
    }
  }

  // ------------------------------------------------------------ per-agent hooks
  /** Live, every few seconds for an online adventurer (before bonds.tick, so a loan can complete a goal). */
  tick(a: AgentState) {
    this.debtTick(a, true);
    this.maybeBorrow(a, true);
    if (this.r.chance(0.004)) {
      const b = this.rivalToChallenge(a);
      if (b) this.duel(a, b);
    }
    if (this.r.chance(0.002)) {
      const pa = this.challenged(a);
      if (pa) this.g.withActor(pa, () => this.offerPlayer(a));
    }
    this.favors.maybeOffer(a);
  }
  /** Offline catch-up step (quiet). */
  coarse(a: AgentState) {
    this.debtTick(a, false);
    this.maybeBorrow(a, false);
    if (this.r.chance(0.03)) {
      const b = this.rivalToChallenge(a, true);
      if (b) this.duel(a, b);
    }
  }

  /** Someone left the realm: loans owed to them are gone, a challenge from them is called off. */
  onLeave(a: AgentState) {
    for (const o of this.g.s.agents) if (o.debt?.to === a.id) delete o.debt;
    this.g.eachPlayer(() => {
      this.rivalLeft(a.id);
      this.favors.onLeave(a.id);
    });
  }

  /** The acting player's offer or contest from someone who left the realm ends, and they are told (in a catch-up, as an absence tells it). */
  private rivalLeft(id: string) {
    const rv = ensureRivalry(mine(this.g));
    const c = rv.cur;
    if (c?.from !== id) return;
    rv.cur = undefined;
    const quiet = this.sim.isQuiet;
    if (c.start !== undefined) this.g.system((quiet ? CONTEST_OFF : CONTEST_LEFT)(c.name), '#ff9f7a');
    else if (!quiet) this.g.system(CHALLENGE_LEFT(c.name), '#ff9f7a');
    this.g.emit('challenge');
  }

  /** Who owes this adventurer money. */
  debtorsOf(a: AgentState): { a: AgentState; gold: number }[] {
    return this.g.s.agents.filter((o) => o.debt?.to === a.id).map((o) => ({ a: o, gold: o.debt!.gold }));
  }

  // ------------------------------------------------------------ the player
  /** S3.5a: whom this adventurer would challenge: of the players who can be asked, the one it holds the coldest grudge against. */
  private challenged(a: AgentState): Actor | undefined {
    const { roster, now } = this.g;
    if (roster.length < 2) return roster[0];
    let best: Actor | undefined;
    let cold = GRUDGE;
    for (const pa of roster) {
      const rv = pa.mine.rivalry;
      if (rv?.cur || (rv?.next ?? 0) > now || pa.rt.delve) continue;
      const v = affinity(a, pa.ref);
      if (v < cold || (!best && v === cold)) ((best = pa), (cold = v));
    }
    return best;
  }

  /** The acting player's offer or contest. */
  get challenge(): PlayerChallenge | undefined {
    return ensureRivalry(mine(this.g)).cur;
  }

  /** A rival of the acting player offers a short hunting contest (whisper + toast; answered from the profile). */
  offerPlayer(a: AgentState, force = false): boolean {
    const g = this.g;
    const rv = ensureRivalry(mine(g));
    const now = g.now;
    if (rv.cur || this.sim.isQuiet || !a.online || g.delve || affinity(a, refOf(g)) > GRUDGE) return false;
    if (!force && (rv.next > now || (a.duelAt ?? 0) > now)) return false;
    const wager = Math.max(0, Math.min(wagerFor(a.gold, a.gold), Math.floor(g.p.gold * 0.1)));
    rv.cur = { from: a.id, name: a.name, wager, expires: now + OFFER_TTL };
    rv.next = now + PLAYER_CHALLENGE_GAP;
    a.duelAt = now + DUEL_COOLDOWN;
    const stake = wager ? ` for ${wager}g` : ' for bragging rights';
    this.say(a, TIE_LINES.playerChallenge, { what: `most kills in ${CONTEST_LEN / 60} minutes`, stake }, [0.5, 1.5], 'whisper');
    g.toast(`${a.name} challenges you to a hunting contest — see their profile`, '#ff9f7a');
    g.emit('challenge');
    return true;
  }

  acceptChallenge(): boolean {
    const g = this.g;
    const c = this.challenge;
    const a = c && this.sim.byId(c.from);
    if (!c || !a || c.start !== undefined) return false;
    c.wager = Math.min(c.wager, Math.max(0, Math.floor(g.p.gold)));
    c.start = g.now;
    c.until = g.now + CONTEST_LEN;
    c.baseP = g.p.stats.kills;
    c.baseA = a.kills;
    this.say(a, TIE_LINES.playerAccept, {}, [1, 3], 'whisper');
    g.system(`Hunting contest with ${a.name}: most kills in ${CONTEST_LEN / 60} minutes${c.wager ? `, ${c.wager}g at stake` : ''}.`, '#ff9f7a');
    g.emit('challenge');
    return true;
  }

  declineChallenge(): boolean {
    const c = this.challenge;
    if (!c || c.start !== undefined) return false;
    const a = this.sim.byId(c.from);
    ensureRivalry(mine(this.g)).cur = undefined;
    if (a) this.say(a, TIE_LINES.playerDecline, {}, [1, 3], 'whisper');
    this.g.emit('challenge');
    return true;
  }

  /** Current contest score (player, rival), or null. */
  contestScore(): { p: number; a: number; left: number } | null {
    const c = this.challenge;
    const a = c && this.sim.byId(c.from);
    if (!c || !a || c.start === undefined) return null;
    return { p: Math.max(0, this.g.p.stats.kills - (c.baseP ?? 0)), a: Math.max(0, a.kills - (c.baseA ?? 0)), left: Math.max(0, (c.until ?? 0) - this.g.now) };
  }

  /** Live upkeep (every few seconds), of each player in the game. */
  update() {
    this.g.eachPlayer(() => (this.favors.update(), this.updateMine()));
  }

  /** The acting player's offers expire, their contests end. */
  private updateMine() {
    const g = this.g;
    const rv = ensureRivalry(mine(g));
    const c = rv.cur;
    if (!c) return;
    const a = this.sim.byId(c.from);
    if (!a) return this.rivalLeft(c.from);
    if (c.start === undefined) {
      if (g.now >= c.expires) {
        rv.cur = undefined;
        g.emit('challenge');
      }
      return;
    }
    if (g.now < (c.until ?? 0)) return;
    const sc = this.contestScore()!;
    rv.cur = undefined;
    const res = sc.p > sc.a ? 1 : sc.p < sc.a ? -1 : 0;
    const me = refOf(g);
    let paid = 0;
    if (res > 0) {
      paid = Math.max(0, Math.min(c.wager, Math.floor(a.gold)));
      a.gold -= paid;
      g.p.gold += paid;
      adjustBond(a, me, 8); // beaten fair and square: grudging respect
    } else if (res < 0) {
      paid = Math.max(0, Math.min(c.wager, Math.floor(g.p.gold)));
      g.p.gold -= paid;
      a.gold += paid;
      adjustBond(a, me, 2);
    } else adjustBond(a, me, 6);
    this.remember(a, { t: g.now, vs: me, name: g.p.name, kind: 'hunt', res: -res, wager: paid });
    this.sim.recordDeed(a, res > 0 ? `Lost a hunting contest to ${g.p.name}.` : res < 0 ? `Beat ${g.p.name} in a hunting contest.` : `Tied ${g.p.name} in a hunting contest.`);
    const score = `${sc.p} to ${sc.a}`;
    g.system(
      res > 0 ? `You won the hunting contest against ${a.name}, ${score}${paid ? ` (+${paid}g)` : ''}.` : res < 0 ? `${a.name} won the hunting contest, ${sc.a} to ${sc.p}${paid ? ` (−${paid}g)` : ''}.` : `The hunting contest with ${a.name} ends in a draw, ${score}.`,
      '#ff9f7a',
    );
    this.say(a, res > 0 ? TIE_LINES.playerWon : res < 0 ? TIE_LINES.playerLost : TIE_LINES.playerDraw, {}, [1, 3], 'whisper');
    g.emit('challenge');
  }

  /** S3.5a: is this offer or contest over for a player who was not there to see it end (or its rival gone)? */
  private over = (c: PlayerChallenge) => !this.sim.byId(c.from) || !(this.g.now < (c.start === undefined ? c.expires : c.until ?? 0));

  /** S3.5a: the acting player has just joined (`Game.addActor`): what ended without them is called off, as after a solo absence. */
  onJoin() {
    this.callOff();
  }

  /** The acting player's offer or contest that ended while they were away goes; a contest that was running is told. */
  private callOff() {
    const rv = mine(this.g).rivalry;
    const c = rv?.cur;
    if (!c || !this.over(c)) return;
    rv!.cur = undefined;
    if (c.start !== undefined) this.g.system(CONTEST_OFF(c.name), '#ff9f7a');
  }

  /** Offline: nobody is punished for being away — pending offers lapse and running contests are called off. */
  coarseStep() {
    this.g.eachPlayer(() => {
      this.favors.coarseStep();
      ensureRivalry(mine(this.g));
      this.callOff();
    });
  }
}
