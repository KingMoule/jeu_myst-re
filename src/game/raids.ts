import { dist } from '../core/util';
import { plural } from '../data/caravans';
import { MAT } from '../data/items';
import { ZONES } from '../data/monsters';
import { RAID_COLOR, RAID_GAP, RAID_LINES, RAID_PACK, RAID_SPOILS, RAID_STAY, TRAP_TIER, TRAP_TIERS, type TrapTierDef } from '../data/trapping';
import { isMe } from './actor';
import type { Game, Monster, Ref } from './game';
import type { AgentState } from './state';
import type { Warren } from './world';

/**
 * Warren raids (Trapping 3.0): every so often a pack from the nearest monster camp tears into a warren. While the
 * pack digs, the critters there go to ground: adventurers' trap lines at that warren come up empty and they move on
 * or answer the call. The player's snares are staked deep and keep filling, so a raid never costs the player anything.
 * Whoever drives the pack off (a fair share of the damage) picks through the larder the raiders tore open: some of
 * the warren's goods and a chance at the rare critter's good. Unanswered, the pack slinks off after RAID_STAY.
 *
 * Runtime only (like the world boss's live fight): nothing here is saved, and offline catch-up simply skips raids.
 */

/** Agent task ref marking "defending a warren" (task kind stays 'fight'). */
export const RAID_REF = 'raid';
/** Most adventurers who answer one call. */
const MAX_DEFENDERS = 4;
/** How far (tiles) the call carries. */
const CALL_RANGE = 60;
/** Share of the pack's total damage a defender needs for the spoils. */
const MIN_SHARE = 0.1;

const JOIN: Record<string, number> = { grinder: 0.8, hunter: 0.9, casual: 0.5, gatherer: 0.3, merchant: 0.15, crafter: 0.1 };

export interface RaidState {
  warren: number;
  pack: Monster[];
  leavesAt: number;
  /** Damage dealt to the pack by each fighter (summed as raiders fall). */
  credit: Map<Ref, number>;
  retask: number;
}

interface RaidRuntime {
  raid: RaidState | null;
  nextAt: number;
  /** Raids repelled / unanswered since load (tests and the UI peek at these). */
  repelled: number;
  fled: number;
}

const RUNTIME = new WeakMap<Game, RaidRuntime>();

export function raidRuntime(g: Game): RaidRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { raid: null, nextAt: g.now + g.sim.r.range(300, 900), repelled: 0, fled: 0 };
    RUNTIME.set(g, rt);
    // a save made mid-raid comes back without its (runtime-only) pack: free the defenders
    for (const a of g.s.agents) if (a.task.ref === RAID_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

/** The warren under attack right now, if any. */
export function raidedWarren(g: Game): number | undefined {
  return RUNTIME.get(g)?.raid?.warren;
}
export function activeRaid(g: Game): RaidState | null {
  return RUNTIME.get(g)?.raid ?? null;
}

const tierOf = (w: Warren): TrapTierDef => TRAP_TIER[w.tier] ?? TRAP_TIERS[0];

/** Hook from Game.worldTick. */
export function raidTick(g: Game, dt: number) {
  const rt = raidRuntime(g);
  const r = rt.raid;
  if (r) {
    if (r.pack.every((m) => m.dead)) return endRaid(g, true);
    if (g.now >= r.leavesAt) return endRaid(g, false);
    keepDefendersOn(g, r, dt);
    return;
  }
  if (g.now >= rt.nextAt) startRaid(g);
}

/** Start a raid (at a given warren, or a random one). Returns the raid, or null if no camp could send a pack. */
export function startRaid(g: Game, warrenIdx?: number): RaidState | null {
  const rt = raidRuntime(g);
  rt.nextAt = g.now + g.sim.r.range(RAID_GAP[0], RAID_GAP[1]);
  if (rt.raid || !g.world.warrens.length) return null;
  const w = g.world.warrens[warrenIdx ?? g.sim.r.int(0, g.world.warrens.length - 1)];
  if (!w) return null;
  const tier = tierOf(w);
  const zone = tier.zone;
  // the nearest camp of the warren's zone sends the pack
  // (the kinds that nest keep to their haunts: never a raiding pack)
  const sps = g.world.spawners.filter((s) => g.world.zoneAt(s.x, s.y) === zone && !s.def.nests);
  if (!sps.length) return null;
  const sp = sps.reduce((a, b) => (dist(a.x, a.y, w.x, w.y) <= dist(b.x, b.y, w.x, w.y) ? a : b));
  const pack: Monster[] = [];
  for (let i = 0; i < RAID_PACK; i++) {
    const t = g.world.randomTileInZone(g.r, zone, { x: w.x, y: w.y, rad: 2 }) ?? [w.x, w.y + 1];
    const m = g.spawnLoose(sp.def, sp.level, t[0] + 0.5, t[1] + 0.5);
    m.raid = w.i;
    // they dig at the mound rather than roam
    m.homeX = w.x + 0.5;
    m.homeY = w.y + 0.5;
    pack.push(m);
  }
  const raid: RaidState = { warren: w.i, pack, leavesAt: g.now + RAID_STAY, credit: new Map(), retask: 0 };
  rt.raid = raid;
  const zn = ZONES[zone]?.name ?? 'the wilds';
  g.say('', `${/^[aeiou]/i.test(sp.def.name) ? 'An' : 'A'} ${sp.def.name} pack is raiding the ${tier.name} in ${zn}! (Level ${sp.level})`, 'event', RAID_COLOR);
  if ((g.p.snares ?? []).some((s) => s.w === w.i)) g.toast(`Raiders at the ${tier.name}! Your snare is staked deep and keeps filling.`, RAID_COLOR);
  callDefenders(g, raid, sp.def.name, tier, zn);
  return raid;
}

function agentSay(g: Game, a: AgentState, lines: string[], vars: Record<string, string>) {
  if (g.sim.isQuiet || !a.online) return;
  let text = (g.sim.r.pick(lines), g.sim.chatter.own(lines)); // (the sim's draw stays, the words are the chat's)
  for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(v);
  a.lastChat = g.now;
  g.say(a.name, text, 'world');
}

function assign(g: Game, a: AgentState, r: RaidState) {
  const live = r.pack.filter((m) => !m.dead);
  if (!live.length) return;
  a.task = { kind: 'fight', ref: RAID_REF, until: r.leavesAt };
  const art = g.sim.rt.get(a.id);
  if (art) {
    art.target = g.sim.r.pick(live);
    art.node = null;
    art.path = [];
  }
}

/** Can this adventurer take on the pack? */
const fitFor = (g: Game, a: AgentState, level: number) => a.online && a.hp > 0 && g.sim.combatLevel(a) >= level - 6 && !g.sim.rt.get(a.id)?.crafting && a.task.kind !== 'rift' && a.task.ref !== 'worldboss';

function callDefenders(g: Game, r: RaidState, mob: string, tier: TrapTierDef, zone: string) {
  const w = g.world.warrens[r.warren];
  const level = r.pack[0].level;
  const near = g.sim
    .online()
    .filter((a) => fitFor(g, a, level) && dist(a.x, a.y, w.x, w.y) < CALL_RANGE)
    .sort((x, y) => dist(x.x, x.y, w.x, w.y) - dist(y.x, y.y, w.x, w.y));
  const joined: AgentState[] = [];
  for (const a of near) {
    if (joined.length >= MAX_DEFENDERS) break;
    // trappers working that very warren always turn on the raiders
    const here = a.task.kind === 'trap' && a.task.tx === w.x && a.task.ty === w.y;
    if (here || g.sim.r.chance(JOIN[a.personality] ?? 0.2)) (assign(g, a, r), joined.push(a));
  }
  const herald = joined.find((a) => a.task.kind === 'fight') ?? null;
  if (herald) agentSay(g, herald, RAID_LINES.call, { mob, warren: tier.name, zone });
}

/** Keep the defenders on the pack (a passing wolf may have distracted them). */
function keepDefendersOn(g: Game, r: RaidState, dt: number) {
  r.retask -= dt;
  if (r.retask > 0) return;
  r.retask = 1;
  const live = r.pack.filter((m) => !m.dead);
  if (!live.length) return;
  for (const a of g.sim.agents) {
    if (!a.online || a.task.ref !== RAID_REF || a.task.kind !== 'fight') continue;
    const art = g.sim.rt.get(a.id);
    if (art && (!art.target || art.target.dead || art.target.raid === undefined)) art.target = g.sim.r.pick(live);
  }
}

/** Hook from Sim.chooseTask: an adventurer picking a new task near a raid may answer it. */
export function raidCall(g: Game, a: AgentState): boolean {
  const r = RUNTIME.get(g)?.raid;
  if (!r || g.now > r.leavesAt - 30) return false;
  const w = g.world.warrens[r.warren];
  const live = r.pack.filter((m) => !m.dead);
  if (!w || !live.length || !fitFor(g, a, live[0].level) || dist(a.x, a.y, w.x, w.y) > CALL_RANGE) return false;
  if (g.sim.agents.filter((b) => b.online && b.task.ref === RAID_REF).length >= MAX_DEFENDERS) return false;
  if (!g.sim.r.chance((JOIN[a.personality] ?? 0.2) * 0.5)) return false;
  assign(g, a, r);
  return true;
}

/** Death hook from Game.killMonster for a raider: bank who hurt it. */
export function onRaiderDeath(g: Game, m: Monster) {
  const r = RUNTIME.get(g)?.raid;
  if (!r || !r.pack.includes(m)) return;
  for (const [ref, v] of m.contrib) if (Number.isFinite(v) && v > 0) r.credit.set(ref, (r.credit.get(ref) ?? 0) + v);
}

function release(g: Game) {
  for (const a of g.sim.agents)
    if (a.task.ref === RAID_REF) {
      a.task.ref = undefined;
      a.task.until = 0;
    }
}

function endRaid(g: Game, repelled: boolean) {
  const rt = raidRuntime(g);
  const r = rt.raid!;
  rt.raid = null;
  const w = g.world.warrens[r.warren];
  const tier = tierOf(w);
  const mob = r.pack[0].def.name;
  release(g);
  if (!repelled) {
    rt.fled++;
    for (const m of r.pack) m.dead = true;
    g.say('', `The ${mob} pack slinks away from the ${tier.name}. The ${plural(tier.critter)} creep back out.`, 'event', '#b0a090');
    return;
  }
  rt.repelled++;
  const total = [...r.credit.values()].reduce((s, v) => s + v, 0) || 1;
  const defenders = [...r.credit.entries()].filter(([, v]) => v / total >= MIN_SHARE).sort((a, b) => b[1] - a[1]);
  const nameOf = (id: Ref) => (isMe(g, id) ? g.p.name : g.sim.byId(id)?.name ?? 'a stranger');
  g.say('', `The raiders are driven off the ${tier.name}${defenders.length ? ` by ${defenders.slice(0, 3).map(([id]) => nameOf(id)).join(', ')}` : ''}.`, 'event', RAID_COLOR);
  const talkers: AgentState[] = [];
  for (const [id] of defenders) {
    const qty = g.r.int(RAID_SPOILS.goods[0], RAID_SPOILS.goods[1]);
    const rare = g.r.chance(RAID_SPOILS.rare) ? 1 : 0;
    if (isMe(g, id)) {
      g.dropLoot(w.x + 0.5 + g.r.range(-0.4, 0.4), w.y + 1.2, { kind: 'mat', id: tier.good, qty }, 0);
      if (rare) g.dropLoot(w.x + 0.5 + g.r.range(-0.4, 0.4), w.y + 1.4, { kind: 'mat', id: tier.rareGood, qty: 1 }, 0);
      g.p.stats.raids = (g.p.stats.raids ?? 0) + 1;
      g.act('raid');
      g.say('', `The raiders had torn open the ${tier.name}'s larder: ${qty} ${MAT[tier.good].name}${rare ? ` and a ${MAT[tier.rareGood].name}` : ''} lie in the dirt.`, 'loot', MAT[rare ? tier.rareGood : tier.good].color);
      g.toast(`Warren defended! Spoils dropped by the ${tier.name}.`, RAID_COLOR);
    } else {
      const a = g.sim.byId(id);
      if (!a) continue;
      a.bag[tier.good] = (a.bag[tier.good] ?? 0) + qty;
      if (rare) a.bag[tier.rareGood] = (a.bag[tier.rareGood] ?? 0) + 1;
      g.sim.recordDeed(a, `Drove a ${mob} pack off the ${tier.name}.`);
      if (a.online) talkers.push(a);
    }
  }
  if (talkers.length) agentSay(g, g.sim.r.pick(talkers), RAID_LINES.clear, { mob, warren: tier.name, good: MAT[tier.good].name });
}

/** An adventurer's trap line at a raided warren comes up empty: the critters have gone to ground. */
export function warrenScarce(g: Game, wx: number, wy: number): boolean {
  const r = RUNTIME.get(g)?.raid;
  if (!r) return false;
  const w = g.world.warrens[r.warren];
  return !!w && w.x === wx && w.y === wy;
}

/** Hook from Sim.catchUp: a live raid ends quietly (raids are not simulated offline). */
export function raidCoarse(g: Game) {
  const rt = raidRuntime(g);
  if (rt.raid) {
    for (const m of rt.raid.pack) m.dead = true;
    rt.raid = null;
    release(g);
  }
  rt.nextAt = g.now + g.sim.r.range(300, 900);
}

/** One line for the warren tooltip/badge. */
export function raidLabel(g: Game, wi: number): string | null {
  const r = RUNTIME.get(g)?.raid;
  if (!r || r.warren !== wi) return null;
  const live = r.pack.filter((m) => !m.dead).length;
  return `Raided! ${live} ${r.pack[0].def.name}${live === 1 ? '' : 's'} digging`;
}
