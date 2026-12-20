import type { Game, Ref } from '../game/game';
import { act } from '../game/ops';
import { PARTY_MAX, type Party, type PartyResult, type PartyRole, type PartyView } from '../game/parties';
import { inviteView, socialOf, type InviteView } from '../game/socialview';

/**
 * The party UI's one door into the party core (`g.sim.parties`, Party 2.0). Every call, event and name the interface
 * needs from `game/parties.ts` goes through here, so a change in the core is a change in this file only.
 * DOM-free: tested in tests/partyui.test.ts.
 */

export type { InviteView, PartyResult, PartyView };

/**
 * The core's events (the player's party only). `invite`: an offer for the player (the card reads `Parties.invite`).
 * `answer`: an adventurer accepted or refused the player; the core toasts that answer itself, so the UI only redraws.
 * `changed` and the others: joins, leaves, kicks and a new leader (the frame also polls a few times a second).
 */
export const PARTY_EVENTS = {
  invite: 'partyInvite',
  answer: 'partyAnswer',
  changed: 'party',
  roster: ['partyJoined', 'partyLeft', 'partyLeader'],
} as const;

export interface GroupView {
  id: number;
  color: string;
  size: number;
  cap: number;
  leader: string;
  goal: string;
  full: boolean;
  /** The player is in this group. */
  yours: boolean;
}

/** The leader is the first member. */
export function leaderOf(p: Party): Ref {
  return p.members[0];
}

/** Seconds left on an offer and the share of its time still to run (for the countdown bar). */
export function countdown(now: number, expires: number, total: number): { secs: number; frac: number } {
  const left = Math.max(0, expires - now);
  return { secs: Math.max(0, Math.ceil(left - 1e-6)), frac: total > 0 ? Math.max(0, Math.min(1, left / total)) : 0 };
}

/** Drops a toast that repeats the one just shown (the core toasts some answers itself). */
export class ToastDedupe {
  private last = '';
  private at = -1e9;
  constructor(private windowMs = 1500) {}
  allow(text: string, nowMs: number): boolean {
    if (text === this.last && nowMs - this.at < this.windowMs) return false;
    this.last = text;
    this.at = nowMs;
    return true;
  }
}

export class PartyApi {
  constructor(private g: Game) {}
  private get core() {
    return this.g.sim.parties;
  }

  /** The player's party for the frame: members with health, role and leader flag, and the goal line. */
  view(): PartyView | null {
    const m = socialOf(this.g);
    return m ? m.party : this.core.view('player');
  }

  invite(): InviteView | null {
    const m = socialOf(this.g);
    return m ? m.invite : inviteView(this.g);
  }

  /** The group's make-up line: the role it seeks and whether it is balanced (false and null without a party). */
  comp(): { need: PartyRole | null; balanced: boolean } {
    const m = socialOf(this.g);
    if (m) return m.party ? { need: m.party.need, balanced: m.party.balanced } : { need: null, balanced: false };
    const p = this.core.playerParty;
    return p ? { need: p.need ?? null, balanced: !!p.balanced } : { need: null, balanced: false };
  }

  /** The group an adventurer belongs to, if any. */
  groupOf(agentId: string): GroupView | null {
    const c = this.core;
    const p = c.partyOf(agentId);
    if (!p) return null;
    return {
      id: p.id,
      color: p.color,
      size: p.members.length,
      cap: PARTY_MAX,
      leader: c.nameOf(leaderOf(p)),
      goal: c.goalText(p),
      full: p.members.length >= PARTY_MAX,
      yours: p.members.includes('player'),
    };
  }

  // S2.4: every action is an op (game/ops.ts `party*`): solo, a plain call; `?realm=server`, the server runs it
  accept(): PartyResult {
    return act(this.g, 'partyAccept');
  }
  decline(): PartyResult {
    return act(this.g, 'partyDecline');
  }
  leave(): PartyResult {
    return act(this.g, 'partyLeave');
  }
  inviteAgent(id: string): PartyResult {
    return act(this.g, 'partyInvite', id);
  }
  askToJoin(partyId: number): PartyResult {
    return act(this.g, 'partyAsk', partyId);
  }
  kick(ref: Ref): PartyResult {
    return act(this.g, 'partyKick', ref);
  }
  setLeader(ref: Ref): PartyResult {
    return act(this.g, 'partyLead', ref);
  }
}

// ---- polish-ui1 §1: confirm a new leader or a kick only once the realm shows it (docs/design/polish-ui1.md §1) ----

export type PendingKind = 'lead' | 'kick';

/** The part of the party view a confirmation reads. */
export type PendingView = { leader: Ref; members: readonly { ref: Ref }[] } | null;

/**
 * On the home server a party op answers "sent" at once (ops.ts PARTY_SENT): the frame keeps the confirmation toast
 * until the mirrored party shows the change. A refusal is toasted by the realm view itself, so a wait that times out
 * is dropped silently.
 */
export class PendingConfirm {
  private waits: { kind: PendingKind; ref: Ref; text: string; at: number }[] = [];
  constructor(readonly timeoutS = 10) {}
  /** Starts a wait; a new wait for the same kind and ref replaces the old one. `nowS`: performance.now() / 1000. */
  expect(kind: PendingKind, ref: Ref, text: string, nowS: number): void {
    this.waits = this.waits.filter((w) => !(w.kind === kind && w.ref === ref));
    this.waits.push({ kind, ref, text, at: nowS });
  }
  /** The texts of the waits the view now confirms (each returned once, then dropped); drops timed-out waits. */
  check(view: PendingView, nowS: number): string[] {
    const out: string[] = [];
    const keep: typeof this.waits = [];
    for (const w of this.waits) {
      const done =
        w.kind === 'lead' ? view !== null && view.leader === w.ref : view === null || !view.members.some((m) => m.ref === w.ref);
      if (done) out.push(w.text);
      else if (nowS - w.at <= this.timeoutS) keep.push(w);
    }
    this.waits = keep;
    return out;
  }
  /** Waits still open. */
  get size(): number {
    return this.waits.length;
  }
}
