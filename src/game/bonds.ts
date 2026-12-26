import { GEARED } from '../data/aims';
import { RNG } from '../core/rng';
import { BASE, MAT, NODE_DEFS, TIER_NAMES, WOOD_TIER_NAMES } from '../data/items';
import { BOND_LINES } from '../data/bonds';
import { RECIPES } from '../data/recipes';
import { levelForXp } from '../data/skills';
import type { Game, Monster, Ref } from './game';
import { itemPower, itemValue, makeItem, tierForIlvl } from './loot';
import { KEEPER_REF, SOLO_REF, isPlayerRef, refOf } from './actor';
import { shutHere } from './bookfolk';
import { fillLine } from './chatter';
import type { Sim } from './sim';
import type { AgentGoal, AgentState } from './state';

/**
 * Bonds & long-term goals. Every adventurer keeps a small opinion map (other adventurers and the player),
 * moved only by real events: grouping, trading, kill contests, market undercuts, whispers. Friends group up
 * and greet each other; rivals sneer at each other's luck; someone fond of the player may send a small gift.
 * Adventurers may also hold one "saving for X" goal, visible on their profile and announced when reached.
 */

/** Max remembered relationships per adventurer. */
export const BOND_CAP = 8;
export const FRIEND = 25;
export const RIVAL = -20;
/** A grudge: cold enough to settle it with a challenge (ties.ts); a lopsided loss deepens it into rivalry. */
export const GRUDGE = -8;
/** How fond of the player an adventurer must be before gifting, and the cooldown between gifts. */
export const GIFT_MIN = 30;
export const GIFT_COOLDOWN = 6 * 3600;
/** Goals older than this are quietly given up. */
const GOAL_GIVEUP = 5 * 86400;
/**
 * What only the realm has (bookfolk.ts), such as the parts of its own beasts: nobody of the solo world saves up for it.
 * (Only the solo world asks here: the realm's adventurers choose as they always did.)
 */
const NONE: ReadonlySet<string> = new Set();
const notToBeHad = (g: Game): ReadonlySet<string> => (g.chunked ? NONE : shutHere(false));
/** A goal nobody can reach here, as saves from before this rule may hold: dropped as they are loaded; a new one is chosen like any other. */
export function dropDeadGoal(g: Game, a: AgentState): void {
  if (a.goal?.mat && notToBeHad(g).has(a.goal.mat)) delete a.goal;
}

export const BOND = {
  party: 6,
  partyPlayer: 8,
  sharedKill: 2,
  trade: 1,
  undercut: -3,
  playerUndercut: -1,
  kSteal: -6,
  rift: -3,
  whisperKind: 3,
  whisperRude: -10,
};

const clamp = (v: number) => (Number.isFinite(v) ? Math.max(-100, Math.min(100, v)) : 0);
const ARMOR_BASE: Record<string, string> = { head: 'helm', chest: 'cuirass', legs: 'greaves', hands: 'gauntlets', feet: 'boots' };

export function affinity(a: AgentState, ref: Ref): number {
  const v = a.bonds?.[ref] ?? 0;
  return Number.isFinite(v) ? v : 0;
}

/**
 * Perf 4d: a copy of an opinion map's keys in key order and their values (`k`, `v`), kept by adjustBond for the maps it
 * has cleaned (every value a finite number, at most BOND_CAP of them) so the next change skips the key list and the
 * hash-table reads. It is only good while nothing else edits the map: fadeBonds keeps it up to date, and any other
 * writer calls `bondsEdited` (a loaded save brings new objects, which have none).
 */
interface BondBook {
  k: string[];
  v: number[];
}
const bondBooks = new WeakMap<Record<string, number>, BondBook>();

/** Take entry `i` out of a book (without splice's array of removed entries). */
function cut(e: BondBook, i: number) {
  const n = e.k.length - 1;
  for (let j = i; j < n; j++) {
    e.k[j] = e.k[j + 1];
    e.v[j] = e.v[j + 1];
  }
  e.k.length = n;
  e.v.length = n;
}

/** For writers outside adjustBond / fadeBonds: `a`'s opinion map was edited in place (adjustBond reads it afresh). */
export function bondsEdited(a: AgentState) {
  if (a.bonds) bondBooks.delete(a.bonds);
}

/** An id adjustBond's book may hold: a plain name, never an array index (those enumerate first) nor `__proto__`. */
const bookable = (ref: string) => ref.length > 0 && !(ref.charCodeAt(0) >= 48 && ref.charCodeAt(0) <= 57) && ref !== '__proto__';

/** Shift an adventurer's opinion of someone, keeping the memory bounded (weakest bonds are forgotten first). */
export function adjustBond(a: AgentState, ref: Ref, d: number) {
  if (ref === a.id || ref === KEEPER_REF || !Number.isFinite(d) || d === 0) return; // (S3.6: nobody has an opinion of the keeper)
  const b = (a.bonds ??= {});
  const e = bondBooks.get(b);
  if (e && bookable(ref)) {
    // the map is exactly its book (finite values, at most BOND_CAP): the same steps as below, read from the book
    const i = e.k.indexOf(ref);
    const v = clamp((i >= 0 ? e.v[i] : 0) + d);
    if (Math.abs(v) < 0.5) {
      delete b[ref];
      if (i >= 0) cut(e, i);
      return;
    }
    const nv = Math.round(v * 10) / 10;
    b[ref] = nv;
    if (i >= 0) {
      e.v[i] = nv;
      return;
    }
    e.k.push(ref);
    e.v.push(nv);
    if (e.k.length > BOND_CAP) {
      // one over the cap: the first of the weakest in key order goes (the new bond is last in key order)
      let w = 0;
      let wv = Math.abs(e.v[0]);
      for (let j = 1; j < e.v.length; j++) {
        const ax = Math.abs(e.v[j]);
        if (ax < wv) {
          wv = ax;
          w = j;
        }
      }
      delete b[e.k[w]];
      cut(e, w);
    }
    return;
  }
  const v = clamp(affinity(a, ref) + d); // a damaged (NaN) memory restarts from neutral
  if (Math.abs(v) < 0.5) delete b[ref];
  else b[ref] = Math.round(v * 10) / 10;
  // damaged saves never hog a slot (perf 3d: counted in place, the key list only built when over the cap)
  // (perf 3e: the weakest bond is found in the same pass; one over the cap, the usual case, drops just that one, the
  // first of equals in key order exactly as the stable sort below would)
  let n = 0;
  let weakest: string | undefined;
  let wv = Infinity;
  // (perf 3f: the key list rather than for-in, which re-checks every key of these dictionary-mode records; only the key
  // in hand is ever deleted, so the walk is the same)
  const ks = Object.keys(b);
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i];
    const x = b[k];
    if (!Number.isFinite(x)) delete b[k];
    else {
      n++;
      const ax = Math.abs(x);
      if (ax < wv) {
        wv = ax;
        weakest = k;
      }
    }
  }
  if (n === BOND_CAP + 1) delete b[weakest!];
  else if (n > BOND_CAP) {
    const keys = Object.keys(b);
    keys.sort((x, y) => Math.abs(b[x]) - Math.abs(b[y]));
    for (const k of keys.slice(0, keys.length - BOND_CAP)) delete b[k];
  }
  // (perf 4d: the map is clean now; its book serves the next changes)
  const k = Object.keys(b);
  if (k.every(bookable)) bondBooks.set(b, { k, v: k.map((x) => b[x]) });
  else bondBooks.delete(b);
}

/**
 * Old feelings fade a little (called on each login). One that does not (realm-parties.md §2.6): a friendship with a player of
 * the shared realm (`p:<n>`) never fades below FRIEND; deeds against them still lower it.
 */
export function fadeBonds(a: AgentState, f = 0.97) {
  if (!a.bonds) return;
  // (perf 4d: a map with a book keeps it, in step: only values change and bonds go, in key order)
  const e = bondBooks.get(a.bonds);
  const k: string[] = [];
  const vs: number[] = [];
  for (const id of Object.keys(a.bonds)) {
    const was = a.bonds[id];
    let v = clamp(was * f);
    if (v > 0 && v < FRIEND && was >= FRIEND && id !== SOLO_REF && isPlayerRef(id)) v = FRIEND;
    if (Math.abs(v) < 1) delete a.bonds[id];
    else {
      const nv = (a.bonds[id] = Math.round(v * 10) / 10);
      k.push(id);
      vs.push(nv);
    }
  }
  if (e) {
    e.k = k;
    e.v = vs;
  }
}

export function opinionLabel(v: number): string {
  if (v >= 60) return 'Devoted';
  if (v >= FRIEND) return 'Friendly';
  if (v >= 8) return 'Warm';
  if (v > -8) return 'Neutral';
  if (v > RIVAL) return 'Cool';
  if (v > -60) return 'Rival';
  return 'Nemesis';
}

/** 0..1 progress toward the goal. */
export function goalProgress(a: AgentState, gl: AgentGoal | undefined = a.goal): number {
  if (!gl) return 0;
  const p = gl.kind === 'gear' ? a.gold / Math.max(1, gl.gold ?? 1) : (a.bag[gl.mat ?? ''] ?? 0) / Math.max(1, gl.qty ?? 1);
  return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0;
}

export class Bonds {
  /** Last time a player whisper warmed this adventurer up (runtime: whisper-spam doesn't buy friendship). */
  private whisperAt = new Map<string, number>();

  constructor(
    private g: Game,
    private sim: Sim,
    private r: RNG,
  ) {}

  private say(from: AgentState, lines: string[], vars: Record<string, string | number>, delay: [number, number] = [2, 7], kind: 'world' | 'whisper' = 'world', spare = false) {
    if (this.sim.isQuiet || !from.online) return;
    // (the sim's own draw stays; the words are the chat's: chatter.ts)
    this.r.pick(lines);
    this.sim.queueLine(from.name, fillLine(this.sim.chatter.own(lines, spare), vars), this.r.range(delay[0], delay[1]), kind);
  }

  private agent(ref: Ref): AgentState | undefined {
    return isPlayerRef(ref) ? undefined : this.sim.byId(ref);
  }

  mutual(a: AgentState, b: AgentState, d: number) {
    adjustBond(a, b.id, d);
    adjustBond(b, a.id, d);
  }

  /** Ids of people this adventurer likes / dislikes most (agents only, still in the realm), strongest first. */
  friendsOf(a: AgentState): AgentState[] {
    return this.listBy(a, (v) => v >= FRIEND, (x, y) => y - x);
  }
  rivalsOf(a: AgentState): AgentState[] {
    return this.listBy(a, (v) => v <= RIVAL, (x, y) => x - y);
  }
  /** Rivals and lesser grudges, coldest first. */
  grudgesOf(a: AgentState): AgentState[] {
    return this.listBy(a, (v) => v <= GRUDGE, (x, y) => x - y);
  }
  private listBy(a: AgentState, keep: (v: number) => boolean, order: (x: number, y: number) => number): AgentState[] {
    const b = a.bonds ?? {};
    return Object.keys(b)
      .filter((k) => !isPlayerRef(k) && keep(b[k]))
      .sort((x, y) => order(b[x], b[y]))
      .map((k) => this.sim.byId(k))
      .filter((x): x is AgentState => !!x);
  }

  /** Party leaders reach further for friends (distance-units bonus used when picking party members). */
  partyBonus(leader: AgentState, a: AgentState): number {
    return Math.max(0, affinity(leader, a.id)) * 0.3 + Math.max(0, affinity(a, leader.id)) * 0.1;
  }

  // ------------------------------------------------------------ events
  onParty(members: AgentState[]) {
    for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) this.mutual(members[i], members[j], BOND.party);
  }
  onPlayerJoined(members: AgentState[]) {
    for (const a of members) adjustBond(a, refOf(this.g), BOND.partyPlayer);
  }

  /** (perf 3f: the sim passes the two adventurers it already looked up) */
  onTrade(buyer: Ref, seller: Ref, b = this.agent(buyer), s = this.agent(seller)) {
    if (b && s) this.mutual(b, s, BOND.trade);
    // (S3.4a: any player, in the game or not: their orders trade while they are away)
    else if (b && isPlayerRef(seller)) adjustBond(b, seller, BOND.trade);
    else if (s && isPlayerRef(buyer)) adjustBond(s, buyer, BOND.trade);
  }

  /** `by` posted a sell order meaningfully under `victim`'s resting ask. */
  onUndercut(victim: Ref, by: AgentState) {
    const v = this.agent(victim);
    if (v && this.r.chance(0.4)) adjustBond(v, by.id, BOND.undercut);
  }

  /** An agent saw player `ref`'s ask well under its own belief while trying to sell the same thing. */
  onPlayerUndercut(a: AgentState, ref: Ref) {
    adjustBond(a, ref, BOND.playerUndercut);
  }

  /** A monster died: contested elite kills breed resentment; partymates who fought together warm up. */
  onKill(killer: Ref, m: Monster) {
    if (!m.elite) return;
    const kp = this.sim.parties.partyOf(killer);
    const k = this.agent(killer);
    for (const [ref, dmg] of m.contrib) {
      if (ref === killer || !(dmg >= m.maxHp * 0.15)) continue;
      const a = this.agent(ref);
      if (!a) continue;
      if (kp && kp.members.includes(ref)) {
        if (k) this.mutual(a, k, BOND.sharedKill);
        else adjustBond(a, refOf(this.g), BOND.sharedKill);
        continue;
      }
      // (out together: it was theirs both, and the outing itself is what they remember)
      if (this.sim.band?.together(ref, killer)) continue;
      adjustBond(a, killer, BOND.kSteal);
      if (affinity(a, killer) <= RIVAL && this.r.chance(0.5)) this.say(a, BOND_LINES.kSteal, { f: k?.name ?? this.g.p.name, mob: m.name }, [1.5, 4]);
    }
  }

  /** Rift: the runner-up in damage resents the top damage dealer a little. */
  onRiftRanking(ranked: [string, number][]) {
    if (ranked.length < 2) return;
    const [top, second] = ranked;
    const a = this.agent(second[0]);
    if (a && second[1] >= top[1] * 0.6) adjustBond(a, top[0], BOND.rift);
  }

  onWhisper(a: AgentState, text: string) {
    if (/\b(noob|idiot|stupid|trash|loser)\b/i.test(text)) return adjustBond(a, refOf(this.g), BOND.whisperRude);
    const last = this.whisperAt.get(a.id) ?? -1e9;
    if (this.g.now - last < 120) return;
    this.whisperAt.set(a.id, this.g.now);
    adjustBond(a, refOf(this.g), BOND.whisperKind);
  }

  /** Someone just logged in (live): old feelings fade a bit, and they may greet an online friend. */
  onLogin(a: AgentState) {
    fadeBonds(a);
    if (this.sim.isQuiet) return;
    const f = this.friendsOf(a).find((x) => x.online);
    if (!f || !this.r.chance(0.6)) return;
    this.say(a, BOND_LINES.greetFriend, { f: f.name }, [2, 6]);
    if (affinity(f, a.id) >= FRIEND / 2 && this.r.chance(0.7)) this.say(f, BOND_LINES.greetBack, { f: a.name }, [7, 13]);
  }

  /** An adventurer really found something rare: friends cheer, a rival sneers. */
  onRareFind(a: AgentState, item: string) {
    if (this.sim.isQuiet || !a.online) return;
    let friend: AgentState | null = null;
    let rival: AgentState | null = null;
    for (const x of this.sim.online()) {
      if (x === a) continue;
      const v = affinity(x, a.id);
      if (v >= FRIEND && (!friend || v > affinity(friend, a.id))) friend = x;
      if (v <= RIVAL && (!rival || v < affinity(rival, a.id))) rival = x;
    }
    if (friend && this.r.chance(0.6)) this.say(friend, BOND_LINES.friendGz, { f: a.name, item }, [3, 8]);
    if (rival && this.r.chance(0.7)) this.say(rival, BOND_LINES.rivalJab, { f: a.name, item }, [5, 12]);
  }

  /** A rival of the player shaves a little under the player's ask when selling the same material. */
  rivalPrice(a: AgentState, mat: string, price: number, ask: { owner: string; price: number } | null | undefined, floor: number): number {
    if (!ask || !isPlayerRef(ask.owner) || affinity(a, ask.owner) > RIVAL) return price;
    if (price < ask.price || price > ask.price * 1.3) return price;
    return Math.max(floor, Math.round(ask.price * 0.97 * 10) / 10);
  }

  // ------------------------------------------------------------ per-agent upkeep
  /** Live, every few seconds for online adventurers: goals and gifts. */
  tick(a: AgentState) {
    this.goalTick(a, 0.002);
    this.maybeGift(a);
  }
  /** Offline catch-up step (quiet): goals only. */
  coarse(a: AgentState) {
    this.goalTick(a, 0.08);
  }

  maybeGift(a: AgentState, force = false): boolean {
    const g = this.g;
    if (!a.online || this.sim.isQuiet || affinity(a, refOf(this.g)) < GIFT_MIN || (a.giftAt ?? 0) > g.now) return false;
    if (!force && !this.r.chance(0.01)) return false;
    const spare = Object.entries(a.bag).filter(([id, q]) => q >= 4 && MAT[id] && MAT[id].baseValue <= 25 && id !== a.goal?.mat);
    a.giftAt = g.now + GIFT_COOLDOWN;
    if (!spare.length) return false;
    const [id, have] = this.r.pick(spare);
    const q = Math.min(have - 1, this.r.int(2, 5));
    a.bag[id] -= q;
    if (a.bag[id] <= 0) delete a.bag[id];
    g.giveMat(refOf(g), id, q);
    this.say(a, BOND_LINES.gift, { mat: MAT[id].name, q }, [0.5, 1.5], 'whisper');
    g.toast(`${a.name} sent you ${q}x ${MAT[id].name}`, '#ffb3d9');
    this.sim.recordDeed(a, `Sent ${g.p.name} a small gift.`);
    return true;
  }

  private goalTick(a: AgentState, setChance: number) {
    const gl = a.goal;
    if (!gl) {
      if (this.r.chance(setChance)) a.goal = this.pickGoal(a) ?? undefined;
      return;
    }
    if (this.g.now - gl.set > GOAL_GIVEUP) {
      a.goal = undefined;
      return;
    }
    if (goalProgress(a) >= 1) this.completeGoal(a);
  }

  /** Choose a goal from the adventurer's real situation (weakest gear slot, or a material their trade uses). */
  pickGoal(a: AgentState): AgentGoal | null {
    const now = this.g.now;
    const cl = levelForXp(a.xp.combat);
    const fighter = a.personality === 'grinder' || a.personality === 'hunter' || a.personality === 'casual';
    if (fighter || this.r.chance(0.3)) {
      const slots: [string, string][] = [['weapon', a.gear.weapon?.base ?? this.r.pick(['sword', 'axe', 'bow', 'staff'])], ...Object.entries(ARMOR_BASE)];
      let best: [string, string] | null = null;
      let bp = Infinity;
      for (const [slot, base] of slots) {
        const cur = a.gear[slot as keyof typeof a.gear];
        const p = cur ? itemPower(cur) : 0;
        if (p < bp) (bp = p), (best = [slot, base]);
      }
      if (best) {
        const ilvl = Math.max(2, cl + 3);
        const tier = tierForIlvl(ilvl);
        const preview = makeItem(new RNG((ilvl * 7919) ^ a.id.length), best[1], tier, ilvl, 2);
        const gold = Math.max(50, Math.round((itemValue(preview) * 1.3) / 10) * 10);
        if (itemPower(preview) > bp * 1.15 && gold > a.gold * 0.5) {
          const b = BASE[best[1]];
          const tn = (b.wood ? WOOD_TIER_NAMES : TIER_NAMES)[tier] ?? '';
          return { kind: 'gear', label: `a fine ${tn ? tn + ' ' : ''}${b.name}`, set: now, gold, base: best[1], tier, ilvl };
        }
      }
    }
    let mat: string | undefined;
    if (a.personality === 'crafter' || a.personality === 'merchant' || a.personality === 'hunter') {
      const shut = notToBeHad(this.g);
      const r = RECIPES.filter((x) => levelForXp(a.xp[x.skill]) >= x.level && !x.inputs.some((i) => GEARED.has(i.id) || shut.has(i.id))).sort((x, y) => y.level - x.level)[0];
      if (r) mat = this.r.pick(r.inputs).id;
    }
    if (!mat) {
      const opts = NODE_DEFS.filter((n) => levelForXp(a.xp[n.skill]) >= n.level).sort((x, y) => y.level - x.level);
      if (opts.length) mat = opts[0].yields;
    }
    if (!mat || !MAT[mat]) return null;
    const qty = MAT[mat].tier >= 4 ? this.r.int(10, 20) : this.r.int(25, 50);
    if ((a.bag[mat] ?? 0) >= qty) return null;
    return { kind: 'mat', label: `a stockpile of ${qty} ${MAT[mat].name}`, set: now, mat, qty };
  }

  completeGoal(a: AgentState) {
    const gl = a.goal;
    if (!gl) return;
    a.goal = undefined;
    if (gl.kind === 'gear') {
      const cost = gl.gold ?? 0;
      if (!(cost > 0) || a.gold < cost || !gl.base || !BASE[gl.base]) return;
      a.gold -= cost;
      this.g.ledger('out', 'commissions', cost);
      const it = makeItem(this.r, gl.base, gl.tier ?? 0, gl.ilvl ?? 1, 2, a.name);
      this.sim.recordDeed(a, `Saved up and commissioned [${it.name}].`);
      this.sim.receiveItem(a, it);
    } else this.sim.recordDeed(a, `Built ${gl.label}.`);
    if (a.online && !this.sim.isQuiet) this.say(a, BOND_LINES.goalDone, { goal: gl.label }, [0.5, 2], 'world', true);
  }
}
