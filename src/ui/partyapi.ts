import { ZONES } from '../data/monsters';
import type { Game, Ref } from '../game/game';
import type { Parties, Party, PartyRole } from '../game/parties';

/**
 * The party UI's one door into the party core (ticket N2). Every call and every name the interface needs from
 * `game/parties.ts` goes through here, so wiring the UI to the Party 2.0 core (ticket N1) is a change in this file only.
 * DOM-free: tested in tests/partyui.test.ts.
 */

/** What every party action answers (N1: `{ ok, reason }`). */
export interface PartyResult {
  ok: boolean;
  reason?: string;
}

/** The Party 2.0 calls (ticket N1). Optional until the core has them: the UI hides a button whose call is missing. */
interface PartyCoreN1 {
  inviteAgent?(id: string): PartyResult;
  askToJoin?(partyId: number): PartyResult;
  kick?(ref: Ref): PartyResult;
  setLeader?(ref: Ref): PartyResult;
  /** The frame rows and the goal line, built by the core (N1 `Parties.view`). */
  view?(ref?: Ref): (Omit<PartyView, 'cap'> & { max?: number }) | null;
  /** A party's purpose in plain words (N1 `Parties.goalText`). */
  goalText?(p: Party | null): string;
}
type Core = Parties & PartyCoreN1;

/**
 * The core's events (N1). `invite`: an offer for the player (the card reads `Parties.invite`). `answer`: an adventurer
 * accepted or refused the player; the core toasts that answer itself, so the UI only redraws. `changed` covers joins,
 * leaves, kicks and a new leader (the frame also polls a few times a second).
 */
export const PARTY_EVENTS = { invite: 'partyInvite', answer: 'partyAnswer', changed: 'party' } as const;

/** Party 2.0 size (design decision Q4). TODO(N1): read the core's cap when it exports one. */
export const PARTY_CAP = 5;

export interface MemberView {
  ref: Ref;
  name: string;
  hp: number;
  maxHp: number;
  role: PartyRole | null;
  leader: boolean;
  you: boolean;
}
export interface PartyView {
  id: number;
  color: string;
  goal: string;
  cap: number;
  members: MemberView[];
  youLead: boolean;
}
export interface InviteView {
  from: string;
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

/** Plain words for a party's purpose, read by someone who never saw the code. */
const GOAL_WORDS: Record<string, string> = {
  rift: 'Fight at the open rift',
  elite: 'Hunt an elite',
  hunt: 'Hunt monsters',
  delve: 'Go down the Stair',
  gather: 'Gather together',
  escort: 'Escort a traveller',
  haul: 'Haul goods to market',
  boss: 'Fight the world boss',
  travel: 'Travel together',
};

/** The leader: today the first member; N1 may keep a `leader` field instead. */
export function leaderOf(p: Party): Ref {
  return (p as Party & { leader?: Ref }).leader ?? p.members[0];
}

export function goalText(g: Game, p: Party): string {
  const core = g.sim.parties as Core;
  if (typeof core.goalText === 'function') return core.goalText(p);
  const raw = (p as { goal: unknown }).goal;
  const kind = typeof raw === 'string' ? raw : ((raw as { kind?: string } | null)?.kind ?? '');
  const lead = g.sim.parties.anchorOf(p);
  const zone = lead ? ZONES[g.world.zoneAt(lead.x, lead.y)]?.name : undefined;
  const where = zone && kind !== 'rift' ? ` in ${zone}` : '';
  if (kind === 'elite' && p.focus) return `Hunt ${p.focus.name}${where}`;
  return (GOAL_WORDS[kind] ?? 'Adventure together') + where;
}

/** Seconds left on an offer and the share of its time still to run (for the countdown bar). */
export function countdown(now: number, expires: number, total: number): { secs: number; frac: number } {
  const left = Math.max(0, expires - now);
  return { secs: Math.max(0, Math.ceil(left - 1e-6)), frac: total > 0 ? Math.max(0, Math.min(1, left / total)) : 0 };
}

/** Drops a toast that repeats the one just shown (the core and the UI may both report the same answer). */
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
  private get core(): Core {
    return this.g.sim.parties as Core;
  }

  /** Which Party 2.0 calls the core has (until N1 lands, the matching buttons stay hidden). */
  get can() {
    const c = this.core;
    return {
      invite: typeof c.inviteAgent === 'function',
      ask: typeof c.askToJoin === 'function',
      kick: typeof c.kick === 'function',
      lead: typeof c.setLeader === 'function',
    };
  }

  view(): PartyView | null {
    const c = this.core;
    if (typeof c.view === 'function') {
      const v = c.view('player');
      return v && { id: v.id, color: v.color, goal: v.goal, cap: v.max ?? PARTY_CAP, members: v.members, youLead: v.youLead };
    }
    const p = c.playerParty;
    if (!p) return null;
    const g = this.g;
    const lead = leaderOf(p);
    const members = p.members.map((ref): MemberView => {
      let hp = 1;
      let maxHp = 1;
      if (ref === 'player') {
        hp = g.p.hp;
        maxHp = g.stats.maxHp;
      } else {
        const a = g.sim.byId(ref);
        if (a) {
          hp = a.hp;
          maxHp = g.sim.stats(a).maxHp;
        }
      }
      return { ref, name: c.nameOf(ref), hp: Math.max(0, hp), maxHp: Math.max(1, maxHp), role: p.roles.get(ref) ?? null, leader: ref === lead, you: ref === 'player' };
    });
    return { id: p.id, color: p.color, goal: goalText(g, p), cap: PARTY_CAP, members, youLead: lead === 'player' };
  }

  invite(): InviteView | null {
    const inv = this.core.invite as { party: Party | null; from?: Ref; goal?: string; role?: PartyRole | null; expires: number } | null;
    if (!inv) return null;
    // N1: a lone adventurer may ask too (no party yet); `from` is who asks
    const p = inv.party;
    const from = inv.from ?? (p ? leaderOf(p) : '');
    return { from: this.core.nameOf(from), size: p ? p.members.length : 1, cap: PARTY_CAP, goal: inv.goal ?? (p ? goalText(this.g, p) : 'Team up'), role: inv.role ?? null, expires: inv.expires };
  }

  /** The group an adventurer belongs to, if any. */
  groupOf(agentId: string): GroupView | null {
    const p = this.core.partyOf(agentId);
    if (!p) return null;
    return {
      id: p.id,
      color: p.color,
      size: p.members.length,
      cap: PARTY_CAP,
      leader: this.core.nameOf(leaderOf(p)),
      goal: goalText(this.g, p),
      full: p.members.length >= PARTY_CAP,
      yours: p.members.includes('player'),
    };
  }

  accept(): PartyResult {
    const ok = this.core.acceptInvite();
    return ok ? { ok } : { ok, reason: 'That group has moved on.' };
  }
  decline(): PartyResult {
    this.core.declineInvite();
    return { ok: true };
  }
  /** TODO(N1): today's `leave()` returns nothing. */
  leave(): PartyResult {
    const r = this.core.leave() as unknown as PartyResult | undefined;
    return r ?? { ok: true };
  }
  inviteAgent(id: string): PartyResult {
    return this.core.inviteAgent?.(id) ?? missing;
  }
  askToJoin(partyId: number): PartyResult {
    return this.core.askToJoin?.(partyId) ?? missing;
  }
  kick(ref: Ref): PartyResult {
    return this.core.kick?.(ref) ?? missing;
  }
  setLeader(ref: Ref): PartyResult {
    return this.core.setLeader?.(ref) ?? missing;
  }
}

/** A call the core does not have yet (TODO(N1)): the UI hides its button, so a player should never see this. */
const missing: PartyResult = { ok: false, reason: 'Not available yet.' };
