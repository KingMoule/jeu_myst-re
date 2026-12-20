// S2.4 (docs/design/s24-ops.md "Build plan" §3): what the realm server tells a player's view about their social life,
// so the party frame, the party invite card and the guild tab show the server's state. The client has no adventurers
// of its own (they are not on the wire before S3), so the server sends what those panels need already worked out:
// - `party`: the player's party as its frame shows it (`Parties.view('player')`) plus the make-up line (need, balanced);
// - `invite`: an adventurers' party offer to the player, as the invite card shows it (`inviteView`);
// - `names`, `levels`: the names of the refs the guild tab names (every guild's leader, the player's guildmates) and
//   each guild's total levels (`Guilds.nameOf` / `totalLevels` read them when the ref is not an adventurer here).
// The server builds it in its mirror (`RealmHost.mirrorState`, key `social`, about once a second when it changes); the
// client keeps it next to its Game (`applySocial`) and the panels read it through `socialOf` (ui/partyapi.ts,
// game/guilds.ts). The solo game never has one: `socialOf` is undefined there and every panel reads its own core.
// DOM-free.
import type { Game, Ref } from './game';
import { PARTY_MAX, type PartyRole, type PartyView } from './parties';

/** An adventurers' party offer to the player, as the invite card shows it (moved here from ui/partyapi.ts). */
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

/** The party frame's view plus the make-up line (Parties 4.0: the role the group seeks, a balanced group). */
export interface PartyMirror extends PartyView {
  need: PartyRole | null;
  balanced: boolean;
}

export interface SocialView {
  party: PartyMirror | null;
  invite: InviteView | null;
  /** Ref -> name, for every guild's leader and the player's guildmates (never 'player': the client knows its own). */
  names: Record<string, string>;
  /** Guild id -> its members' total levels (as `Guilds.totalLevels` counts them on the server). */
  levels: Record<string, number>;
}

const MIRRORS = new WeakMap<Game, SocialView>();

/** The server's social view of this Game's player (realm client only; undefined in the solo game and on the server). */
export function socialOf(g: Game): SocialView | undefined {
  return MIRRORS.get(g);
}

/** Keeps (or with null, forgets) the server's social view for this Game. */
export function setSocial(g: Game, v: SocialView | null): void {
  if (v) MIRRORS.set(g, v);
  else MIRRORS.delete(g);
}

/** The party offer to the player as the invite card shows it (what `PartyApi.invite` computed before S2.4), or null. */
export function inviteView(g: Game): InviteView | null {
  const c = g.sim.parties;
  const inv = c.invite;
  if (!inv) return null;
  // a lone adventurer may ask too (no party yet); `from` is who asks
  const p = inv.party;
  return { from: c.nameOf(inv.from), fromRef: inv.from, partyId: p ? p.id : null, size: p ? p.members.length : 1, cap: PARTY_MAX, goal: inv.goal, role: inv.role ?? null, expires: inv.expires };
}

/**
 * The server side: the acting player's social view, built from the realm's Game (Build plan §3.1).
 * TODO(S2.4 W1.4): party (view + need/balanced), invite (`inviteView`), names and levels as the plan rules.
 */
export function socialView(g: Game): SocialView {
  void g;
  return { party: null, invite: null, names: {}, levels: {} };
}

/**
 * The client side: the server's social view arrives (`gs.social`, null when the server has none). Kept for the
 * panels; emits `party` when the party or the invite changed (and `partyInvite` for a new offer). Build plan §3.2.
 * TODO(S2.4 W1.4): the shape check and the events. True if anything the panels show changed.
 */
export function applySocial(g: Game, raw: unknown): boolean {
  setSocial(g, raw && typeof raw === 'object' ? (raw as SocialView) : null);
  return false;
}
