// S2.4 (docs/design/s24-ops.md): the guild's and the party's player actions that had no answer of their own (a void
// call, a boolean the panel wrapped), as functions of the Game with one, so the realm server can tell done from
// refused (src/game/ops.ts lists them as ops). In the solo game each does exactly what its panel did before (same
// calls, same order, same events). Also `freeSeat`: what the realm server clears when the player in the seat changes.
// DOM-free.
import type { Game } from './game';
import { refOf } from './actor';
import type { PartyResult } from './parties';

/** The adventurers' party offer taken (what `PartyApi.accept` answered before S2.4). */
export function partyAccept(g: Game): PartyResult {
  return g.sim.parties.acceptInvite() ? { ok: true, reason: '', code: 'ok' } : { ok: false, reason: 'That group has moved on.', code: 'none' };
}

/** The adventurers' party offer turned down (always answers ok, as `PartyApi.decline` did). */
export function partyDecline(g: Game): PartyResult {
  g.sim.parties.declineInvite();
  return { ok: true, reason: '', code: 'ok' };
}

/** The guild's invite taken. False if it lapsed, the guild is full or gone (the guild tab redraws either way). */
export function guildAccept(g: Game): boolean {
  return g.sim.guilds.acceptInvite();
}

/** The guild's invite turned down. False if there was none. */
export function guildDecline(g: Game): boolean {
  const had = !!g.sim.guilds.invite;
  g.sim.guilds.declineInvite();
  return had;
}

/** The player leaves their guild. False if they were in none. */
export function guildLeave(g: Game): boolean {
  const had = !!g.sim.guilds.playerGuild;
  g.sim.guilds.leave();
  return had;
}

/**
 * The realm server's seat changes hands (a player joins or leaves: S2 has one 'player' at a time): the seat leaves its
 * party (and whoever is out with it) and drops the offers made to it, so the next player never inherits them. Guild membership is not touched
 * (founding and joining are solo until S3.2). Never called in the solo game.
 */
export function freeSeat(g: Game): void {
  const P = g.sim.parties;
  if (P.playerParty) P.leave(refOf(g));
  P.invite = null;
  g.sim.guilds.invite = null;
  g.sim.band?.gone(refOf(g));
}
