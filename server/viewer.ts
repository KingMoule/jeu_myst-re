// S3.6a (docs/design/server-s3.md "Build plan S3.6"): what one player's client is shown of the realm's saved state (the
// view's `w` sites and `gs` mirror, src/game/realm/wire.ts). The client holds a GameState of the solo shape whose player is
// `player`; on the server the realm's half is `g.s`, their own half `g.actor.mine`, and they are `p:<n>`. So each part is
// put back together here, for the acting player (call inside `withActor`), and their ref becomes `player`. Another
// player's standing, mail, commissions and rights never leave the server: only what every player may see of the board.
// Read only: nothing is made or repaired in the Game's state.
import { SOLO_REF } from '../src/game/actor';
import { SPONSOR_REF, sponsorOwner } from '../src/game/caravans';
import type { Ref } from '../src/game/game';

/** `v` with the viewer's ref read as `player` wherever it stands alone (a key or a whole string), as their client knows them. */
export function asPlayer<T>(v: T, me: Ref): T {
  const j = JSON.stringify(v ?? null);
  const ref = JSON.stringify(me);
  const cargo = JSON.stringify(sponsorOwner(me));
  if (!j.includes(ref) && !j.includes(cargo)) return v;
  return JSON.parse(j.replaceAll(ref, JSON.stringify(SOLO_REF)).replaceAll(cargo, JSON.stringify(SPONSOR_REF))) as T;
}
// (the rest, `sitesFor` and `mirrorFor`: ticket S3.6a-W1.2)
