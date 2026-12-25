// S3.6c (docs/design/server-s3.md "Build plan S3.6c"): a character deleted from a shared realm. What the realm still kept for them,
// by ref, goes: what they had on the Trading Post and in the mail is cancelled for good (nobody is paid), their commissions are
// everyone's again, and no record of the realm names them by ref. What says only their name stays (a plaque, the Chronicle).
import { activeCaravan, sponsorOwner } from './caravans';
import type { Game, Ref } from './game';
import { takeOrders } from './market';

/** Every mention of `ref` in saved data, taken out: an entry of a list, a key, a field. */
function strike(v: unknown, ref: Ref) {
  if (Array.isArray(v)) {
    for (let i = v.length - 1; i >= 0; i--) v[i] === ref ? v.splice(i, 1) : strike(v[i], ref);
  } else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) k === ref || o[k] === ref ? delete o[k] : strike(o[k], ref);
  }
}

/** The realm forgets player `ref`, who is not in the game. Safe to do twice. The coin it held for them leaves with them (ledger). */
export function forgetPlayer(g: Game, ref: Ref) {
  if (g.byRef.has(ref)) throw new Error(`${ref} is in the game`);
  const s = g.s;
  const m = s.market;
  // the Trading Post: orders, crates of a wagon they sent, listings, mail
  const orders = m.orders.filter((o) => o.owner === ref || o.owner === sponsorOwner(ref));
  const coin = orders.reduce((n, o) => n + (o.side === 'buy' ? o.price * o.qty : 0), m.away?.[ref]?.gold ?? 0);
  takeOrders(m, orders);
  for (let i = m.listings.length - 1; i >= 0; i--) if (m.listings[i].seller === ref) m.listings.splice(i, 1);
  if (m.away) {
    delete m.away[ref];
    if (!Object.keys(m.away).length) delete m.away;
  }
  if (coin > 0) g.ledger('out', 'departed', coin);
  // a wagon of theirs on the road is the drovers' own now
  const cv = activeCaravan(g);
  if (s.sponsorCargo?.by === ref) delete s.sponsorCargo;
  if (cv?.sponsor?.by === ref) delete cv.sponsor;
  if (cv) strike([cv.pNear, cv.pDmg], ref);
  // the boards: their commissions are for anyone; the notices that only a quest of theirs needed come down
  for (const c of s.contracts.open) if (c.to === ref) delete c.to, delete c.forYou;
  const needs = s.contracts.needs;
  if (needs) needs.open = needs.open.filter((n) => n.to !== ref);
  for (const a of s.agents) if (a.duels) a.duels = a.duels.filter((d) => d.vs !== ref);
  g.sim.guilds.forget(ref);
  // what lies on the ground for them, and the blows they struck
  for (let i = g.loot.length - 1; i >= 0; i--) if (g.loot[i].owner === ref) g.loot.splice(i, 1);
  for (const x of g.monsters) x.contrib.delete(ref);
  // the marks a season's work owes them: the whole row (`strike` would leave its numbers behind)
  if (s.works?.owed) {
    s.works.owed = s.works.owed.filter((row) => row[0] !== ref);
    if (!s.works.owed.length) delete s.works.owed;
  }
  // everything else that is saved (the book was done above, and is long)
  for (const [k, v] of Object.entries(s)) if (k !== 'market' && k !== 'player') strike(v, ref);
}
