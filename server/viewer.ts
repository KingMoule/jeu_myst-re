// S3.6a (docs/design/server-s3.md "Build plan S3.6"): what one player's client is shown of the realm's saved state (the
// view's `w` sites and `gs` mirror, src/game/realm/wire.ts). The client holds a GameState of the solo shape whose player is
// `player`; on the server the realm's half is `g.s`, their own half `g.actor.mine`, and they are `p:<n>`. So each part is
// put back together here, for the acting player (call inside `withActor`), and their ref becomes `player`. Another
// player's standing, mail, commissions and rights never leave the server: only what every player may see of the board.
// Read only: nothing is made or repaired in the Game's state.
import { SOLO_REF, type PlayerWorld } from '../src/game/actor';
import { SPONSOR_REF, sponsorOwner } from '../src/game/caravans';
import { isFor, newContracts, type ContractsState } from '../src/game/contracts';
import type { Game, Ref } from '../src/game/game';
import { newMailbox } from '../src/game/mail';
import type { RosterRow } from '../src/game/realm/folkkit';
import { seasonIndex, type SeasonSave } from '../src/game/seasons';
import { seasonWire } from '../src/game/seasonsave';
import { croftVisitsFor } from '../src/game/croftvisit';
import { socialView } from '../src/game/socialview';
import { totalLevel } from '../src/game/state';
import { residentsTown, townWire } from '../src/game/townkit';
import type { WorksSave } from '../src/game/works';
import { marketParts } from './marketwire';
import { OWN_CONTRACTS } from './realmdocs';

/** `v` with the viewer's ref read as `player` wherever it stands alone (a key or a whole string), as their client knows them. */
export function asPlayer<T>(v: T, me: Ref): T {
  const j = JSON.stringify(v ?? null);
  const ref = JSON.stringify(me);
  const cargo = JSON.stringify(sponsorOwner(me));
  if (!j.includes(ref) && !j.includes(cargo)) return v;
  return JSON.parse(j.replaceAll(ref, JSON.stringify(SOLO_REF)).replaceAll(cargo, JSON.stringify(SPONSOR_REF))) as T;
}

/** `o` without `keys` (a shallow copy). */
function without<T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> {
  const out = { ...o };
  for (const k of keys) delete out[k];
  return out;
}

/** The sites (`RealmHost.siteState`): the realm's camps and laid blocks, their own ruins, places and blocks. */
export function sitesFor(g: Game): Record<string, unknown> {
  const s = g.s;
  const own = g.actor.mine;
  const { stones = 0, best, toll, pegs, pegDay } = s.places ?? {};
  return {
    camps: s.camps ?? null,
    ruins: own.ruins ?? null,
    places: own.places || stones || best || toll || pegs ? { ...(own.places ?? { found: [], seen: [], d: {} }), stones, ...(best && { best }), ...(toll && { toll }), ...(pegs && { pegs, pegDay }) } : null,
    works: s.works ? worksFor(s.works, own, g.actor.ref) : null,
  };
}

/** The works as they see them: the plaque's other rows (names only), their own blocks as `mine`. */
function worksFor(w: WorksSave, own: PlayerWorld, me: Ref) {
  const marks: Record<string, [string, number][]> = {};
  for (const [id, rows] of Object.entries(w.marks)) {
    const others = rows.filter((r) => r[2] !== me).map(([name, n]): [string, number] => [name, n]);
    if (others.length) marks[id] = others;
  }
  // (the season's work without any other player's ref; what is owed to players who left stays here)
  const { season } = w;
  const theirs = own.works?.own;
  return { ...without(w, 'season', 'own', 'owed'), marks, mine: own.works?.mine ?? {}, ...(season && { season: seasonWire(season, me) }), ...(theirs && { own: theirs }) };
}

/** The board and their own record in one, as the solo game keeps them. */
function contractsFor(c: ContractsState, own: PlayerWorld, me: Ref) {
  const mine = own.contracts ?? newContracts();
  const out: ContractsState = { ...without(c, 'guestSponsorAt') };
  for (const k of OWN_CONTRACTS) {
    if (k === 'grand') continue;
    if (mine[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = mine[k];
    else delete out[k];
  }
  // the Moot's order: the realm's lines with their own deliveries (contracts.ts `grandOf`, without making their record)
  if (c.grand) out.grand = mine.grand?.week === c.grand.week ? mine.grand : { ...c.grand, lines: c.grand.lines.map((l) => ({ ...l, got: 0 })), done: false };
  out.open = c.open.filter((o) => isFor(o, me)).map((o) => without(o, 'to'));
  if (c.needs) {
    out.needs = {
      ...c.needs,
      open: c.needs.open.filter((n) => !n.q || n.to === me).map((n) => without(n, 'to')),
      log: c.needs.log.map((l) => (l.you === undefined ? l : l.you === me ? { ...l, you: true } : without(l, 'you'))),
    };
  }
  if (c.gathering) {
    const given = c.gathering.repBy?.[me];
    out.gathering = { ...without(c.gathering, 'repBy', 'repGiven'), ...(given === undefined ? {} : { repGiven: given }) };
    if (c.gathering.sponsor === me) delete out.gathering.sponsorName; // (the solo game names the player itself)
  }
  if (c.gatherLog) out.gatherLog = c.gatherLog.map((l) => (l.who ? { ...without(l, 'who'), ...(l.who.includes(me) ? { you: true } : {}) } : l));
  return out;
}

/** The season with their own keepsakes and flourishes, and how often they have warmed the town. */
function seasonFor(v: SeasonSave, own: PlayerWorld, me: Ref): SeasonSave {
  const out: SeasonSave = { ...v, ...(own.season ?? {}) };
  if (v.fest) {
    const warm = v.fest.warmBy?.[me];
    const names = Object.entries(v.fest.names ?? {}).filter(([ref]) => ref !== me);
    out.fest = { ...without(v.fest, 'warmBy', 'names'), ...(warm === undefined ? {} : { warm }), ...(names.length ? { names: Object.fromEntries(names) } : {}) };
  }
  return out;
}

const lists = new WeakMap<Game, { min: number; rows: readonly RosterRow[] }>();

/** R2-live (docs/design/r2-live.md §5): who is in the realm (`gs.folk`), made once a minute of game time for everyone. */
function folkList(g: Game): readonly RosterRow[] {
  const min = Math.floor(g.now / 60);
  let l = lists.get(g);
  if (l?.min !== min) {
    const folk = g.sim.folk!;
    const rows = g.s.agents.map(
      (a): RosterRow => [Number(a.id.slice(1)), a.name, a.personality, g.sim.combatLevel(a), totalLevel(a.xp), Math.round(a.gold), a.kills, a.deepest ?? 0, a.online ? 1 : 0, folk.body(a)?.act ?? 'idle', folk.where(a)],
    );
    lists.set(g, (l = { min, rows: Object.freeze(rows) }));
  }
  return l.rows;
}

/** The mirrored GameState (`RealmHost.mirrorState`), key by key as the client's Game keeps it. */
export function mirrorFor(g: Game): Record<string, unknown> {
  const s = g.s;
  const own = g.actor.mine;
  const me = g.actor.ref;
  // (never `away`: what waits for others)
  const market = { ...without(s.market, 'away'), mailbox: own.mailbox ?? newMailbox() };
  // R2-live: with adventurers the book, the board and the trades go by parts (marketwire.ts)
  if (g.sim.folk) Object.assign(market, { orders: [], listings: [], history: {} });
  const v: Record<string, unknown> = {
    season: s.season || own.season ? seasonFor(s.season ?? { idx: seasonIndex(s.time), turns: 0 }, own, me) : null,
    worldBoss: s.worldBoss ?? null,
    market,
    contracts: contractsFor(s.contracts, own, me),
    rift: s.rift,
    realm2: own.realm2 ?? null,
    guilds: s.guilds ?? null,
    social: socialView(g),
  };
  // S3.5b: their own croft, whole, and nobody else's (absent until they claim one)
  if (own.homestead) v.homestead = own.homestead;
  // at the plot: whose crofts there are to look at, and the face of the one they look at (away from it: null)
  if (g.world.croft) v.crofts = croftVisitsFor(g);
  for (const k of Object.keys(v)) v[k] = asPlayer(v[k], me);
  if (g.sim.folk) Object.assign(v, marketParts(g, me), { folk: folkList(g) });
  // who is out with them, who would come (no such key while that is closed)
  if (g.sim.band) v.band = g.sim.band.view(me);
  // what the drawn town tells everybody, the same frozen object for all (never `s.town`, the realm's own record of it)
  if (residentsTown(g)) v.town = townWire(g);
  return v;
}
