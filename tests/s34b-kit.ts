// S3.4b tests' shared staging (docs/design/server-s3.md "Build plan S3.4b" §6), on top of tests/s33b-kit.ts (fresh, second,
// as, put, heard, withKeeper) and tests/s34-kit.ts (purse, leave, rejoin, drift, inRealm): notices put on the board by hand,
// a player's standing, a gathering called now and brought to its end. No assertions here.
import { charOf, type Actor } from '../src/game/actor';
import { contractsOf, type Contract, type GearContract } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { GATHER_LEN, SPONSOR_FEE, sponsorGathering, tickGatherings, type Gathering } from '../src/game/gatherings';
import { postNeed, type Need } from '../src/game/needs';
import type { AgentState } from '../src/game/state';
import { as, put } from './s33b-kit';
import { inRealm } from './s34-kit';

/** Player `a` stands this well with these patrons (points; the others keep theirs). */
export function standing(a: Actor, rep: Record<string, number>) {
  const C = contractsOf(a.mine);
  C.rep = { ...C.rep, ...rep };
}

let next = 9000;
/** A request on the board: 5 hides for the Quartermaster, 100 gold, unless `o` says otherwise. */
export function request(g: Game, o: Partial<Contract> = {}): Contract {
  const c: Contract = { id: next++, patron: 'the Quartermaster', mat: 'hide', qty: 5, gold: 100, skill: 'combat', xp: 50, postedAt: g.now, expiresAt: g.now + 5000, ...o };
  g.s.contracts.open.push(c);
  return c;
}

/** A gear order on the board: a sword of item level 1+, common... magic at least, for the Quartermaster, 300 gold. */
export function gearOrder(g: Game, o: Partial<GearContract> = {}): GearContract {
  const gc: GearContract = { id: next++, patron: 'the Quartermaster', base: 'sword', minIlvl: 1, minRarity: 1, gold: 300, skill: 'smithing', xp: 80, postedAt: g.now, expiresAt: g.now + 5000, ...o };
  (g.s.contracts.gear ??= []).push(gc);
  return gc;
}

/** Adventurer `w` (with 5000 gold: stage before `drift`) pins a need: 5 hides, 60 gold. */
export function pin(g: Game, w: AgentState, o: Partial<Need> = {}): Need {
  w.gold = 5000;
  return postNeed(g, { id: 0, kind: 'inputs', by: w.id, name: w.name, hub: 'town', mat: 'hide', qty: 5, why: 'Boots', pay0: 60, postedAt: g.now, expiresAt: g.now + 9000, ...o }, false);
}

/** A gathering of `patron` that opens now and has no guest yet, called by nobody. No other one is due. */
export function gather(g: Game, patron: string): Gathering {
  const C = g.s.contracts;
  const st = g.world.stations.find((x) => x.id === 'contracts')!;
  C.gatherNextAt = g.now + 1e9;
  return (C.gathering = { id: 500, patron, x: st.x - 3, y: st.y + 1, at: g.now, ends: g.now + GATHER_LEN, by: {}, came: [] });
}

/** Player `a` pays for `patron`'s gathering (Trusted, with the fee in their purse), and it opens now. */
export function sponsor(g: Game, a: Actor, patron: string): Gathering {
  standing(a, { [patron]: 150 });
  charOf(g, a).gold += SPONSOR_FEE;
  const r = as(g, a, () => sponsorGathering(g, patron));
  if (!r.ok) throw new Error(r.msg);
  g.s.contracts.gatherNextAt = g.now + 1e9;
  const G = g.s.contracts.gathering!;
  g.s.time = G.at;
  return G;
}

/** Player `a` stands at the gathering (`far`: at the edge of town, out of reach). */
export function goTo(g: Game, a: Actor, G: Gathering, far = false) {
  put(g, a, G.x + 0.5 + (far ? 20 : 0), G.y + 0.5);
}

/** The board's 5 s tick of the gatherings, in a realm phase (players near an open one arrive). */
export const gatherTick = (g: Game, quiet = false) => inRealm(g, () => tickGatherings(g, 5, quiet));

/** The gathering's time is up: it closes (honours, thanks, the log). */
export function endIt(g: Game, G: Gathering, quiet = false) {
  g.s.time = G.ends + 1;
  gatherTick(g, quiet);
}
