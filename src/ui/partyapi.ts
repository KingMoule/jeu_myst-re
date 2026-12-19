import type { Game, Ref } from '../game/game';
import { PARTY_MAX, type Party, type PartyResult, type PartyRole, type PartyView } from '../game/parties';

/**
 * The party UI's one door into the party core (`g.sim.parties`, Party 2.0). Every call, event and name the interface
 * needs from `game/parties.ts` goes through here, so a change in the core is a change in this file only.
 * DOM-free: tested in tests/partyui.test.ts.
 */

export type { PartyResult, PartyView };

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

export interface InviteView {
  from: string;
  /** Who asks, and their party (null: a lone adventurer). */
  fromRef: Ref;
  partyId: number | null;
  size: number;
  cap: number;
  goal: string;
  role: PartyRole | null;
  /** Game time (`g.now`, seconds) when the offer lapses. */
  expires: number;
}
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
    return this.core.view('player');
  }

  invite(): InviteView | null {
    const c = this.core;
    const inv = c.invite;
    if (!inv) return null;
    // a lone adventurer may ask too (no party yet); `from` is who asks
    const p = inv.party;
    return { from: c.nameOf(inv.from), fromRef: inv.from, partyId: p ? p.id : null, size: p ? p.members.length : 1, cap: PARTY_MAX, goal: inv.goal, role: inv.role ?? null, expires: inv.expires };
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

  accept(): PartyResult {
    return this.core.acceptInvite() ? { ok: true, reason: '', code: 'ok' } : { ok: false, reason: 'That group has moved on.', code: 'none' };
  }
  decline(): PartyResult {
    this.core.declineInvite();
    return { ok: true, reason: '', code: 'ok' };
  }
  leave(): PartyResult {
    return this.core.leave('player');
  }
  inviteAgent(id: string): PartyResult {
    return this.core.inviteAgent(id, 'player');
  }
  askToJoin(partyId: number): PartyResult {
    return this.core.askToJoin(partyId, 'player');
  }
  kick(ref: Ref): PartyResult {
    return this.core.kick(ref, 'player');
  }
  setLeader(ref: Ref): PartyResult {
    return this.core.setLeader(ref, 'player');
  }
}
