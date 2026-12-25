/**
 * The notice board's bounties (Quests Q7, docs/design/quests.md §3c, §4, §6).
 *
 * Schedule: a pure function of world time and the seed. Each band posts one bounty per realm half-day (`BOUNTY_SLOT`)
 * on a named, affixed elite of one of its kinds. While the player plays, the target walks near one of its kind's
 * spawners and adventurers in the band are pulled to hunt it (`bountyCall`, from Sim.chooseTask). The first kill
 * claims it; everyone who struck it within the share window (`BOUNTY_SHARE` s before the kill) is paid.
 * Offline (`bountyCoarse`, from Sim.catchUp) the band's online hunters may claim it the same way, coarsely.
 *
 * Saved: only the claims (GameState.bounties, optional, defaults cover old saves). The live target is runtime-only.
 */
import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { ELITE_MOD, eliteFirstName, type EliteModId } from '../data/elites';
import { MONSTER, ZONES, monsterStats } from '../data/monsters';
import {
  BOUNTY_AFFIX,
  BOUNTY_BANDS,
  BOUNTY_BAND,
  BOUNTY_CLAIM_LINES,
  BOUNTY_COLOR,
  BOUNTY_EVENT,
  BOUNTY_GOLD_PER_LEVEL,
  BOUNTY_HUNT,
  BOUNTY_LOG,
  BOUNTY_MIN_LEVEL,
  BOUNTY_MODS,
  BOUNTY_POSTED,
  BOUNTY_PULL_MAX,
  BOUNTY_PULL_SHARE,
  BOUNTY_SHARE,
  BOUNTY_SHARE_LINES,
  BOUNTY_SHARER_CUT,
  BOUNTY_SLOT,
  BOUNTY_TALES,
  type BountyBand,
} from '../data/questboard';
import { isMe, isPlayerRef, refOf } from './actor';
import { applyElite } from './elites';
import { makeItem, randomDrop } from './loot';
import type { Game, Monster, Ref } from './game';
import { actorOf, charOf } from './actor';
import type { Payee } from './shares';
import { bountyOwedRng, rollOwed } from './questrewards';
import { itemColor } from './sets';
import type { AgentState, GameState } from './state';

/** One bounty notice (derived, never saved). */
export interface Bounty {
  band: string;
  slot: number;
  kind: string;
  mod: EliteModId;
  /** The target's name ("Grimtooth the Restless"). */
  name: string;
  level: number;
  gold: number;
  startsAt: number;
  endsAt: number;
}

/** A claim (saved, most recent first). */
export interface BountyClaim {
  band: string;
  slot: number;
  /** Who landed the killing blow (an adventurer's name, or the player's). */
  by: string;
  /** World time of the kill. */
  at: number;
  /** Names of the others paid in the share window. */
  shared: string[];
  /** The claimer's line about the kill (what was said, or would have been, offline). */
  line?: string;
  /** Gold paid to the player for this bounty (killer or sharer). */
  paid?: number;
  /** Claimed during catch-up (the book reads "Claimed by ..."). */
  offline?: boolean;
}

export interface BountySave {
  /** Last slot already handled offline. */
  done: number;
  claims: BountyClaim[];
}

/** Marker on a live target (runtime). */
export interface BountyMark {
  band: string;
  slot: number;
  /** Last hit time per striker (the share window). */
  hits: Map<Ref, number>;
  /** The player's deaths when it was posted: a kill without dying adds a second roll. */
  deaths: number;
}

export const BOUNTY_REF = 'bounty';

const slotRng = (seed: number, slot: number, band: number) => new RNG((seed ^ Math.imul(slot + 7, 0x2c1b3c6d) ^ Math.imul(band + 1, 0x297a2d39)) >>> 0);

export const bandTop = (b: BountyBand) => ZONES[b.zone].maxLevel;
/** What a band's notice pays: its base, or with `mod` the gold on the notice of a target with that affix. */
export const bountyGold = (b: BountyBand, mod?: EliteModId) => Math.round(BOUNTY_GOLD_PER_LEVEL * bandTop(b) * (mod ? BOUNTY_AFFIX[mod].gold : 1));
/** The claimer's line about a kill: one of the common ones or of the affix's own (one draw of `r`). */
const claimLine = (r: RNG, mod: EliteModId) => r.pick([...BOUNTY_CLAIM_LINES, ...BOUNTY_TALES[mod]]);

/** The bounty a band posts for a slot (pure). */
export function bountyFor(seed: number, slot: number, bandIdx: number): Bounty {
  const b = BOUNTY_BANDS[bandIdx];
  const r = slotRng(seed, slot, bandIdx);
  const kind = r.pick(b.kinds);
  const mod = r.pick(BOUNTY_MODS);
  const name = `${eliteFirstName((a) => r.pick(a))} the ${r.pick(ELITE_MOD[mod].epithets)}`;
  const level = bandTop(b);
  return { band: b.id, slot, kind, mod, name, level, gold: bountyGold(b, mod), startsAt: slot * BOUNTY_SLOT, endsAt: (slot + 1) * BOUNTY_SLOT };
}

export const bountySlot = (t: number) => Math.floor(Math.max(0, t) / BOUNTY_SLOT);

export function ensureBounties(s: GameState): BountySave {
  const v = s.bounties as unknown;
  // a damaged save (not an object, junk claims) is repaired here, never thrown on (Q10)
  if (!v || typeof v !== 'object' || Array.isArray(v)) s.bounties = { done: bountySlot(s.time) - 1, claims: [] };
  const b = s.bounties!;
  if (!Number.isFinite(b.done)) b.done = bountySlot(s.time) - 1;
  if (!Array.isArray(b.claims)) b.claims = [];
  else if (b.claims.some((c) => !c || typeof c !== 'object')) b.claims = b.claims.filter((c) => c && typeof c === 'object');
  return b;
}

/**
 * QA11 (Q10 follow-up): `bounties` checked on load (save.ts `migrate`), like the other optional realm saves. A damaged
 * shape is repaired (not an object, a broken cursor, junk claims or claim fields); a healthy save is left as it is.
 */
export function sanitizeBounties(raw: { bounties?: unknown; time?: unknown }) {
  const v = raw.bounties as any;
  if (v === undefined) return;
  const now = Number.isFinite(raw.time) ? (raw.time as number) : 0;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return void (raw.bounties = { done: bountySlot(now) - 1, claims: [] });
  // the cursor never runs ahead of the realm's clock (a future one would stop every offline claim until then)
  if (!Number.isFinite(v.done) || v.done > bountySlot(now)) v.done = bountySlot(now) - 1;
  const ok = (c: any) => !!c && typeof c === 'object' && !Array.isArray(c) && typeof c.band === 'string' && Number.isFinite(c.slot) && typeof c.by === 'string' && !!c.by && Number.isFinite(c.at);
  if (!Array.isArray(v.claims)) v.claims = [];
  const seen = new Set<string>();
  const keep = (c: any) => {
    if (!ok(c) || seen.has(`${c.band}|${c.slot}`)) return false;
    seen.add(`${c.band}|${c.slot}`);
    return true;
  };
  if (v.claims.length > BOUNTY_LOG || !v.claims.every(keep)) {
    seen.clear();
    v.claims = v.claims.filter(keep).slice(0, BOUNTY_LOG);
  }
  for (const c of v.claims as any[]) {
    if (!Array.isArray(c.shared)) c.shared = [];
    else if (c.shared.some((x: unknown) => typeof x !== 'string')) c.shared = c.shared.filter((x: unknown) => typeof x === 'string');
    if (c.line !== undefined && typeof c.line !== 'string') delete c.line;
    if (c.paid !== undefined && !Number.isFinite(c.paid)) delete c.paid;
    if (c.offline !== undefined && typeof c.offline !== 'boolean') delete c.offline;
  }
}

export function claimOf(s: GameState, band: string, slot: number): BountyClaim | undefined {
  const claims = s.bounties?.claims;
  return Array.isArray(claims) ? claims.find((c) => c && c.band === band && c.slot === slot) : undefined;
}

/** The live notices (for the book): this slot's bounty per band, with its claim if any. */
export function liveNotices(g: Game): { bounty: Bounty; claim?: BountyClaim }[] {
  const slot = bountySlot(g.now);
  return BOUNTY_BANDS.map((_, i) => {
    const bounty = bountyFor(g.s.seed, slot, i);
    return { bounty, claim: claimOf(g.s, bounty.band, slot) };
  });
}

// ------------------------------------------------------------------ live

interface BountyRuntime {
  slot: number;
  /** Live target per band index (null: none walking). */
  mobs: (Monster | null)[];
  retask: number;
  /** Online adventurers per band (Combat `BOUNTY_MIN_LEVEL`+), counted each second by `bountyTick`. */
  inBand: number[];
  /** Of those, how many hunt the band's target now (kept exact between counts by `bountyCall`). */
  hunting: number[];
}
const RUNTIME = new WeakMap<Game, BountyRuntime>();

/**
 * Q7 follow-up: the notice of the slot a return lands in is held for the player. The catch-up never claims that slot
 * (older ones still are), and live adventurers are not pulled to its target for `BOUNTY_HOLD` seconds of play after
 * the return. Runtime only (a reload runs a new catch-up, which sets a new hold).
 */
export const BOUNTY_HOLD = 600;
const HOLD = new WeakMap<Game, { slot: number; until: number }>();

/** Hook from Sim.catchUpSteps, before its first step: an absence of `away` seconds ends at world time `end`. */
export function holdBounty(g: Game, end: number, away: number) {
  // a short gap (a hidden tab, a quick reload) holds nothing, and a hold already on this slot is never extended
  if (!(away >= BOUNTY_HOLD)) return;
  const slot = bountySlot(end);
  if (HOLD.get(g)?.slot === slot) return;
  HOLD.set(g, { slot, until: end + BOUNTY_HOLD });
}

/** Is the live notice of `slot` still held for the player (no adventurer may be pulled to it)? */
export function bountyHeld(g: Game, slot: number): boolean {
  const h = HOLD.get(g);
  return !!h && h.slot === slot && g.now < h.until;
}

function rtOf(g: Game): BountyRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { slot: -1, mobs: BOUNTY_BANDS.map(() => null), retask: 0, inBand: BOUNTY_BANDS.map(() => 0), hunting: BOUNTY_BANDS.map(() => 0) };
    RUNTIME.set(g, rt);
    // a save made mid-hunt comes back without its (runtime-only) target: free its hunters
    for (const a of g.s.agents) if (a.task.ref === BOUNTY_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

/** The live target of a band, if walking. */
export function bountyTarget(g: Game, band: string): Monster | null {
  const i = BOUNTY_BANDS.findIndex((b) => b.id === band);
  const m = i >= 0 ? rtOf(g).mobs[i] : null;
  return m && !m.dead ? m : null;
}

function spawnTarget(g: Game, bt: Bounty, i: number): Monster | null {
  const def = MONSTER[bt.kind];
  if (!def) return null;
  const sps = g.world.spawners.filter((sp) => sp.def.id === bt.kind);
  if (!sps.length) return null;
  const r = slotRng(g.s.seed ^ 0x5eed, bt.slot, i);
  const sp = r.pick(sps);
  const m = g.spawnLoose(def, bt.level, sp.x + 0.5, sp.y + 0.5);
  applyElite(m, [bt.mod], bt.name);
  m.elite!.color = BOUNTY_COLOR;
  m.bounty = { band: bt.band, slot: bt.slot, hits: new Map(), deaths: g.p.stats.deaths };
  return m;
}

/** Hook from Game.worldTick (solo realm only). Posts the slot's targets, keeps hunters locked on, counts the bands. */
export function bountyTick(g: Game, dt: number) {
  const rt = rtOf(g);
  const slot = bountySlot(g.now);
  if (slot !== rt.slot) {
    rt.slot = slot;
    ensureBounties(g.s).done = Math.max(ensureBounties(g.s).done, slot - 1);
    for (let i = 0; i < BOUNTY_BANDS.length; i++) {
      const old = rt.mobs[i];
      if (old && !old.dead) old.dead = true;
      rt.mobs[i] = null;
      const bt = bountyFor(g.s.seed, slot, i);
      if (claimOf(g.s, bt.band, slot)) continue;
      rt.mobs[i] = spawnTarget(g, bt, i);
      const m = rt.mobs[i];
      if (m && g.now - bt.startsAt < 60) g.say('', fill(BOUNTY_POSTED, { mob: bt.name, mod: ELITE_MOD[bt.mod].label.toLowerCase(), kind: m.def.name.toLowerCase(), zone: ZONES[BOUNTY_BAND[bt.band].zone].name }), 'event', BOUNTY_COLOR);
    }
    for (const a of g.s.agents) if (a.task.ref === BOUNTY_REF) release(a);
  }
  rt.retask -= dt;
  if (rt.retask > 0) return;
  rt.retask = 1;
  rt.inBand.fill(0);
  rt.hunting.fill(0);
  // Only the live pool can take a hunt through chooseTask. Far agents use
  // bountyCoarse instead and must not inflate the room for live hunters.
  for (const a of g.sim.livePool()) {
    if (!a.online) continue;
    const i = bandIndexOf(g, a);
    if (i >= 0) rt.inBand[i]++;
    if (a.task.ref !== BOUNTY_REF || a.task.kind !== 'fight') continue;
    const m = i >= 0 ? rt.mobs[i] : null;
    const art = g.sim.rt.get(a.id);
    if (!m || m.dead) {
      release(a);
      continue;
    }
    rt.hunting[i]++;
    if (art && art.target !== m && (!art.target || art.target.dead || dist(a.x, a.y, art.target.x, art.target.y) > 6)) art.target = m;
  }
}

/** How many of a band's `inBand` online adventurers its hunt may take (live: at once; offline: the party). */
export const bountyRoom = (inBand: number) => Math.min(BOUNTY_PULL_MAX, Math.floor(inBand / BOUNTY_PULL_SHARE));

function release(a: AgentState) {
  a.task.ref = undefined;
  a.task.until = 0;
}

/** The band an adventurer hunts in (by combat level; -1: below `BOUNTY_MIN_LEVEL` or every band). */
function bandFor(level: number): number {
  if (level < BOUNTY_MIN_LEVEL) return -1;
  for (let i = BOUNTY_BANDS.length - 1; i >= 0; i--) if (level >= ZONES[BOUNTY_BANDS[i].zone].minLevel) return i;
  return -1;
}
function bandIndexOf(g: Game, a: AgentState): number {
  return bandFor(g.sim.combatLevel(a));
}

/** How keen each kind of adventurer is on a notice. */
const KEEN: Record<string, number> = { hunter: 0.35, grinder: 0.3, casual: 0.12, merchant: 0.05, gatherer: 0.03, crafter: 0.03 };

/**
 * Hook from Sim.chooseTask, after the realm's events (world boss, caravan, raid, camp, gathering, ruin walk, rift)
 * had their say: an adventurer of a band with a live target may go after it, while the band's hunt has room
 * (`bountyRoom`). Never one whose task still carries a job's mark (a rescue, an escort, a haul, a camp, a role, or
 * the hunt it just did): that job ends first, and a hunter goes back to its own life before it may hunt again.
 */
export function bountyCall(g: Game, a: AgentState): boolean {
  const rt = RUNTIME.get(g);
  if (!rt || a.task.ref || a.hp <= 0) return false;
  const i = bandIndexOf(g, a);
  const m = i >= 0 ? rt.mobs[i] : null;
  if (!m || m.dead || rt.hunting[i] >= bountyRoom(rt.inBand[i])) return false;
  if (bountyHeld(g, rt.slot)) return false;
  if (g.sim.rt.get(a.id)?.crafting) return false;
  if (!g.sim.r.chance(KEEN[a.personality] ?? 0.05)) return false;
  rt.hunting[i]++;
  a.task = { kind: 'fight', ref: BOUNTY_REF, until: g.now + BOUNTY_HUNT };
  const art = g.sim.rt.get(a.id);
  if (art) {
    art.target = m;
    art.node = null;
    art.path = [];
  }
  return true;
}

/** Hook from Game's damage: who struck the target, and when (the share window). */
export function bountyHit(m: Monster, src: Ref, now: number) {
  m.bounty?.hits.set(src, now);
}

const fill = (tpl: string, v: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

function logClaim(g: Game, c: BountyClaim) {
  const s = ensureBounties(g.s);
  s.claims = s.claims.filter((x) => !(x.band === c.band && x.slot === c.slot));
  s.claims.unshift(c);
  if (s.claims.length > BOUNTY_LOG) s.claims.length = BOUNTY_LOG;
}

/** Pay the player their part: gold, a rare-floor roll (`loot`: its rarity bonus, by the target's affix), and a second roll for a kill without dying. The first piece may be a unique they are owed instead (questrewards.ts). */
function payPlayer(g: Game, m: Monster, gold: number, loot: number, second: boolean): number {
  g.credit(refOf(g), gold, 'bounty');
  g.ledger('in', 'bounty', gold);
  const owed = rollOwed(g, bountyOwedRng(g, m.bounty!.band, m.bounty!.slot), m.level + 1);
  if (owed) {
    g.dropLoot(m.x, m.y + 0.5, { kind: 'item', item: owed }, 0);
    g.say('', `${m.name} was carrying [${owed.name}]. The realm pays what it owed you.`, 'loot', itemColor(owed));
  }
  for (let n = (second ? 2 : 1) - (owed ? 1 : 0); n > 0; n--) {
    let it = randomDrop(g.r, m.level + 1, g.stats.magicFind, loot);
    if (it.rarity < 2) it = makeItem(g.r, it.base, it.tier, it.ilvl, 2);
    g.dropLoot(m.x + g.r.range(-0.6, 0.6), m.y + g.r.range(-0.6, 0.6), { kind: 'item', item: it }, 0);
  }
  return gold;
}

/**
 * Death hook from Game.killMonster for a bounty target (after its normal elite rewards), with the kill's paid players
 * (shares.ts `killPayees`). One player on it who is the acting one (solo always): paid as the killer, or the sharer's
 * cut for a hit in the share window, and a kill without dying since the posting adds a second roll. Two or more
 * players in the game on it, or a lone paid player who is not the acting one (a server; S3 follow-up): each paid
 * player gets their part as the acting player, the killer the whole bounty and the others the sharer's cut (no second
 * roll: the posting counts one player's deaths).
 */
export function onBountyDeath(g: Game, m: Monster, killer: Ref, pay: readonly Payee[] = []) {
  const mark = m.bounty!;
  const band = BOUNTY_BAND[mark.band];
  if (!band || claimOf(g.s, mark.band, mark.slot)) return;
  const nameOf = (id: Ref) => (isMe(g, id) ? g.p.name : isPlayerRef(id) ? nameOfActor(g, id) : g.sim.byId(id)?.name ?? '');
  const zone = ZONES[band.zone].name;
  // the pay and the spoil of the notice as posted (what its card shows)
  const { mod, gold } = bountyFor(g.s.seed, mark.slot, BOUNTY_BANDS.indexOf(band));
  const loot = BOUNTY_AFFIX[mod].loot;
  const sharers = [...mark.hits.entries()].filter(([id, t]) => id !== killer && g.now - t <= BOUNTY_SHARE).map(([id]) => id);
  let paid = 0;
  const tell = (v: number, own: boolean) => {
    g.say('', `The board pays you ${v}g for ${m.name}${own ? '' : ' (your share)'}.`, 'loot', BOUNTY_COLOR);
    g.toast(`Bounty: +${v}g`, BOUNTY_COLOR);
  };
  // the pay list whenever the realm holds several players on it, or its one paid player is not the acting one (a server)
  if (playersOn(g, m) >= 2 || (pay.length === 1 && pay[0].a.ref !== refOf(g))) {
    // several players: each paid player as the acting one (the book keeps the killer's pay, or the first share)
    for (const { a } of pay)
      g.withActor(a, () => {
        const own = a.ref === killer;
        const v = payPlayer(g, m, own ? gold : Math.round(gold * BOUNTY_SHARER_CUT), loot, false);
        if (own || !paid) paid = v;
        tell(v, own);
      });
  } else {
    const second = g.p.stats.deaths === mark.deaths;
    if (isMe(g, killer)) paid = payPlayer(g, m, gold, loot, second);
    else if (sharers.includes(refOf(g))) paid = payPlayer(g, m, Math.round(gold * BOUNTY_SHARER_CUT), loot, false);
    if (paid) tell(paid, isMe(g, killer));
  }
  const agentPay = (a: AgentState, share: number) => {
    const v = Math.round(gold * share);
    a.gold += v;
    g.ledger('in', 'bounty', v);
  };
  const claimer = isPlayerRef(killer) ? null : g.sim.byId(killer);
  if (claimer) {
    agentPay(claimer, 1);
    g.sim.recordDeed(claimer, `Claimed the bounty on ${m.name}.`);
  }
  for (const id of sharers) {
    const a = isPlayerRef(id) ? null : g.sim.byId(id);
    if (a) agentPay(a, BOUNTY_SHARER_CUT);
  }
  const by = nameOf(killer);
  if (!by) return;
  const line = claimer ? fill(claimLine(g.sim.r, mod), { mob: m.name, kind: m.def.name.toLowerCase(), zone }) : undefined;
  logClaim(g, { band: mark.band, slot: mark.slot, by, at: Math.round(g.now), shared: sharers.map(nameOf).filter((x) => x), ...(line ? { line } : {}), ...(paid ? { paid } : {}) });
  // (S3.6b: the player who claimed it reads "You", every other player their name)
  const told = (who: string, own: boolean) => g.say('', fill(BOUNTY_EVENT, { who, mob: m.name, zone }), 'event', BOUNTY_COLOR, own);
  if (isMe(g, killer)) g.eachPlayer(() => told(isMe(g, killer) ? 'You' : by, true));
  else told(by, false);
  // for the sound layer (audio/questcues.ts): who claimed it (the player, or paid a share) and where it fell
  g.emit('bounty', isMe(g, killer) || paid > 0, m.x, m.y);
  // the claimer speaks through the chat director (a real kill); a sharer may answer
  if (claimer && line && g.sim.director.claim(claimer)) g.say(claimer.name, line, 'world');
  const other = sharers.map((id) => (isPlayerRef(id) ? null : g.sim.byId(id))).find((a): a is AgentState => !!a && a.online);
  if (claimer && other && g.sim.r.chance(0.4) && g.sim.director.allow(other, 2 /* Prio.Rare */)) g.say(other.name, fill((g.sim.r.pick(BOUNTY_SHARE_LINES), g.sim.chatter.own(BOUNTY_SHARE_LINES)), { who: claimer.name, mob: m.name }), 'world');
  const rt = RUNTIME.get(g);
  if (rt) for (let i = 0; i < rt.mobs.length; i++) if (rt.mobs[i] === m) rt.mobs[i] = null;
  const bi = BOUNTY_BANDS.indexOf(band);
  for (const a of g.s.agents) if (a.task.ref === BOUNTY_REF && bandIndexOf(g, a) === bi) release(a);
}

const nameOfActor = (g: Game, id: Ref) => {
  const a = actorOf(g, id);
  return a ? charOf(g, a).name : '';
};

/** How many players in the game struck `m` (its contribution entries with an actor: shares.ts `killPayees` counts the same way). */
function playersOn(g: Game, m: Monster): number {
  let n = 0;
  for (const r of m.contrib.keys()) if (isPlayerRef(r) && actorOf(g, r)) n++;
  return n;
}

// ------------------------------------------------------------------ offline

/** Most missed slots resolved in one catch-up step. */
const COARSE_MAX = 8;

/**
 * Hook from Sim.catchUp (each coarse step): every slot a quarter gone since is hunted by a small party of the band's
 * online adventurers (`bountyRoom`: one in `BOUNTY_PULL_SHARE`, at most `BOUNTY_PULL_MAX`; none busy with a job).
 * The strongest claims it (the killing blow), the others share. Same pay as live; no player pay (the player was away).
 * The claimer's line is kept on the claim (the book shows it), never said. Its dice are its own (`slotRng`): the
 * realm's stream (`sim.r`) is untouched, so a catch-up runs the same realm with or without the board.
 */
export function bountyCoarse(g: Game) {
  const rt = RUNTIME.get(g);
  if (rt) {
    for (let i = 0; i < rt.mobs.length; i++) {
      const m = rt.mobs[i];
      if (m) m.dead = true;
      rt.mobs[i] = null;
    }
    // the next live tick posts the slot it finds (unless claimed meanwhile)
    rt.slot = -1;
  }
  const s = ensureBounties(g.s);
  const cur = bountySlot(g.now);
  if (s.done < cur - COARSE_MAX) s.done = cur - COARSE_MAX;
  // a slot is hunted once a quarter of it has passed (the live target walks the whole slot)
  const ready = Math.floor((g.now - BOUNTY_SLOT / 4) / BOUNTY_SLOT);
  const held = HOLD.get(g)?.slot;
  for (let slot = Math.max(1, s.done + 1); slot <= ready; slot++) {
    // the slot the return lands in stays open for the player (a later catch-up may still claim it)
    if (slot === held) break;
    s.done = slot;
    for (let i = 0; i < BOUNTY_BANDS.length; i++) coarseHunt(g, bountyFor(g.s.seed, slot, i), i);
  }
}

function coarseHunt(g: Game, bt: Bounty, i: number) {
  if (claimOf(g.s, bt.band, bt.slot)) return;
  const sim = g.sim;
  const def = MONSTER[bt.kind];
  if (!def) return;
  const hp = monsterStats(bt.level, def).hp * 2.6 * (ELITE_MOD[bt.mod].hpMul ?? 1);
  const r = slotRng(g.s.seed ^ 0xb0c7, bt.slot, i);
  let inBand = 0;
  const keen: { a: AgentState; eff: number }[] = [];
  for (const a of sim.online()) {
    if (bandIndexOf(g, a) !== i) continue;
    inBand++;
    if (a.task.ref || !r.chance(Math.min(0.9, (KEEN[a.personality] ?? 0.05) * 3))) continue;
    const st = sim.stats(a);
    keen.push({ a, eff: (st.dmg / st.atkInterval) * r.range(0.4, 1) });
  }
  const hunters = keen.sort((x, y) => y.eff - x.eff).slice(0, bountyRoom(inBand));
  // a few minutes of a real fight, counting the walk
  if (!hunters.length || hunters.reduce((t, h) => t + h.eff, 0) * 90 < hp) return;
  const gold = bt.gold;
  const zone = ZONES[BOUNTY_BANDS[i].zone].name;
  hunters.forEach((h, k) => {
    const v = Math.round(gold * (k === 0 ? 1 : BOUNTY_SHARER_CUT));
    h.a.gold += v;
    g.ledger('in', 'bounty', v);
  });
  const claimer = hunters[0].a;
  sim.recordDeed(claimer, `Claimed the bounty on ${bt.name}.`);
  const line = fill(claimLine(r, bt.mod), { mob: bt.name, kind: def.name.toLowerCase(), zone });
  logClaim(g, { band: bt.band, slot: bt.slot, by: claimer.name, at: Math.round(Math.min(g.now, bt.endsAt)), shared: hunters.slice(1).map((h) => h.a.name), line, offline: true });
}
