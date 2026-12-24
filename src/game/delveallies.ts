/**
 * Dungeon 5.0 — delve companions. The player may ask adventurers to come down the Hollow Stair with them.
 *
 * Everything here is runtime only (never saved): accepted invites wait at the entrance until the next descent, and the
 * companions below live on the DelveRun. While below, an adventurer is "away" in the overworld (a parked task that
 * keeps lapsing, so a save made mid-run heals itself on load). Companions follow the player's footsteps, fight what
 * fights the party, take a cut of the gold the player picks up, and talk about the run when they climb back out.
 */
import { agentSpoils } from './bookdrops';
import { clamp, dist } from '../core/util';
import { MAT } from '../data/items';
import { levelForXp } from '../data/skills';
import { adjustBond, affinity, FRIEND, RIVAL } from './bonds';
import { sidestep } from './behaviors';
import { depthLevel, delveEntrance, DELVE_NAME, type DelveRun } from './dungeon';
import type { Game, Monster, Ref } from './game';
import { isMe, isPlayerRef, refOf, type Actor } from './actor';
import type { AgentState } from './state';

/** At most this many companions (the player makes a party of three). */
export const ALLY_MAX = 2;
/** Each standing companion takes this share of the gold the player picks up below. */
export const ALLY_CUT = 0.12;
/** Companions hold back a little so the run stays the player's. */
const ALLY_DMG = 0.75;
/** Level gap allowed between the player and a companion. */
export const ALLY_SPREAD = 12;
/** Someone who said no is not asked again this soon (seconds). */
const ASK_COOLDOWN = 120;
/** How far away the player can reach someone: friends and guildmates answer from anywhere. */
const ASK_RANGE = 40;

export interface DelveAlly {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  timer: number;
  target: Monster | null;
  down: boolean;
  face: number;
  moving: boolean;
  /** Gold taken as their cut, kills made, deepest floor walked with the player. */
  gold: number;
  kills: number;
  depth: number;
  shards: number;
}

export type InviteWhy = 'ok' | 'busy' | 'rival' | 'green' | 'deep' | 'hurt' | 'mood' | 'full' | 'asked';
export interface InviteAnswer {
  ok: boolean;
  why: InviteWhy;
}

const invited = new WeakMap<Actor, string[]>();
const asked = new WeakMap<Actor, Map<string, number>>();
/** The player's footsteps on the current floor (companions walk them). */
const trail = new WeakMap<Actor, { x: number; y: number }[]>();

const FIGHTERS = new Set(['grinder', 'hunter', 'casual']);

const playerCl = (g: Game) => g.level('combat');
/**
 * In a group that is not the player's (Party 2.0: the player's own partymates come down the Stair with them as
 * companions without being asked, see `partyCompanions`, and stay partymates below).
 */
const otherParty = (g: Game, a: AgentState) => {
  const p = g.sim.parties?.partyOf(a.id);
  return !!p && p !== g.sim.parties.playerParty;
};
const agentCl = (a: AgentState) => levelForXp(a.xp?.combat ?? 0);

/** Accepted invites waiting for the next descent. */
export function invitedAllies(g: Game): AgentState[] {
  const ids = invited.get(g.actor) ?? [];
  const out = ids.map((id) => g.sim.byId(id)).filter((a): a is AgentState => !!a && a.online && a.hp > 0);
  if (out.length !== ids.length) invited.set(g.actor, out.map((a) => a.id));
  return out;
}
/** Companions below with the player (standing or not). */
export const delveAllies = (g: Game): DelveAlly[] => g.delve?.allies ?? [];
export const isDelveAlly = (g: Game, ref: Ref) => !!g.delve?.allies?.some((al) => al.id === ref && !al.down);
const allyOf = (g: Game, ref: Ref) => g.delve?.allies?.find((al) => al.id === ref && !al.down);

/**
 * Who the player could ask along: online adventurers of fitting strength who are not in a rift or another group.
 * Friends and guildmates first, then whoever stands nearby.
 */
export function inviteCandidates(g: Game): AgentState[] {
  const pl = playerCl(g);
  const going = new Set(invited.get(g.actor) ?? []);
  const mine = g.sim.guilds?.guildOf(refOf(g)) ?? null;
  const scored: { a: AgentState; s: number }[] = [];
  for (const a of g.s.agents) {
    if (!a.online || !(a.hp > 0) || going.has(a.id) || a.task.kind === 'rift' || otherParty(g, a)) continue;
    const cl = agentCl(a);
    if (cl < 5 || Math.abs(cl - pl) > ALLY_SPREAD) continue;
    const bond = affinity(a, refOf(g));
    const kin = !!mine && mine.members.includes(a.id);
    const near = !g.delve && dist(a.x, a.y, g.p.x, g.p.y) < ASK_RANGE;
    if (!kin && bond < FRIEND && !near) continue;
    scored.push({ a, s: bond + (kin ? 40 : 0) + (near ? 10 - dist(a.x, a.y, g.p.x, g.p.y) / 4 : 0) });
  }
  scored.sort((x, y) => y.s - x.s);
  return scored.slice(0, 8).map((x) => x.a);
}

/**
 * Would this adventurer come along right now? Busy hands, a grudge, a level gap, an empty health bar or plain mood can
 * all say no; friendship and a shared guild say yes. `roll` in [0,1) decides the close calls.
 */
export function inviteOdds(g: Game, a: AgentState, depth = 1): { odds: number; why: InviteWhy } {
  if ((invited.get(g.actor) ?? []).length >= ALLY_MAX) return { odds: 0, why: 'full' };
  if (a.task.kind === 'rift' || otherParty(g, a)) return { odds: 0, why: 'busy' };
  const bond = affinity(a, refOf(g));
  if (bond <= RIVAL) return { odds: 0, why: 'rival' };
  const cl = agentCl(a);
  if (cl < 5) return { odds: 0, why: 'green' };
  if (depthLevel(depth) - cl > 8) return { odds: 0, why: 'deep' };
  const maxHp = g.sim.stats(a)?.maxHp ?? 1;
  if (a.hp < maxHp * 0.4) return { odds: 0.1, why: 'hurt' };
  const mine = g.sim.guilds?.guildOf(refOf(g)) ?? null;
  const kin = !!mine && mine.members.includes(a.id);
  const mate = !!g.sim.parties?.playerParty && g.sim.parties.partyOf(a.id) === g.sim.parties.playerParty;
  let odds = 0.4 + bond / 80 + (kin ? 0.35 : 0) + (mate ? 0.3 : 0) + (FIGHTERS.has(a.personality) ? 0.15 : -0.05);
  const busy = a.task.kind === 'craft' || a.task.kind === 'trade' || a.task.kind === 'farm' || a.task.kind === 'trap';
  if (busy) odds -= 0.25;
  odds = clamp(odds, 0.05, 0.95);
  return { odds, why: busy ? 'busy' : 'mood' };
}

const YES = [
  'sure, I will meet you at the Stair. lead the way',
  'down the Hollow Stair? count me in',
  'been wanting company down there. on my way',
  'yes! I will keep your back clear',
];
const NO: Record<Exclude<InviteWhy, 'ok' | 'full'>, string[]> = {
  busy: ['busy right now, sorry. next time?', 'mid-job here, can not drop it', 'ask me later, I am tied up'],
  rival: ['with you? no.', 'find someone else.'],
  green: ['I would only slow you down down there'],
  deep: ['that deep? not with my gear', 'too deep for me, I would be a liability'],
  hurt: ['barely standing as it is. maybe after I patch up', 'need to heal first, sorry'],
  mood: ['not feeling it today', 'pass for now, thanks for asking', 'I will sit this one out'],
  asked: ['you already asked. still no'],
};

/** Ask an adventurer along on the next descent. They answer in a whisper; a yes waits at the entrance. */
export function inviteAlly(g: Game, a: AgentState, depth = 1, roll = g.r.next()): InviteAnswer {
  if (g.delve) return { ok: false, why: 'busy' };
  const list = invited.get(g.actor) ?? [];
  if (list.includes(a.id)) return { ok: true, why: 'ok' };
  if (list.length >= ALLY_MAX) return { ok: false, why: 'full' };
  const cool = asked.get(g.actor) ?? new Map<string, number>();
  asked.set(g.actor, cool);
  if ((cool.get(a.id) ?? -1e9) > g.now) {
    g.say(a.name, g.r.pick(NO.asked), 'whisper');
    return { ok: false, why: 'asked' };
  }
  const { odds, why } = inviteOdds(g, a, depth);
  if (roll < odds) {
    invited.set(g.actor, [...list, a.id]);
    g.say(a.name, g.r.pick(YES), 'whisper');
    return { ok: true, why: 'ok' };
  }
  cool.set(a.id, g.now + ASK_COOLDOWN);
  const w = why === 'full' || why === 'ok' ? 'mood' : why;
  g.say(a.name, g.r.pick(NO[w]), 'whisper');
  return { ok: false, why: w };
}

/** Drop an accepted invite (before descending). */
export function uninviteAlly(g: Game, id: string) {
  invited.set(g.actor, (invited.get(g.actor) ?? []).filter((x) => x !== id));
}

// ------------------------------------------------------------------ below ground
/** Park an adventurer in the overworld while they are below (the task keeps lapsing, so nothing sticks in a save). */
function park(g: Game, a: AgentState) {
  a.task = { kind: 'return', until: g.now + 5 };
  const rt = g.sim.rt.get(a.id);
  if (rt) {
    rt.path = [];
    rt.target = null;
    rt.node = null;
  }
  if (a.toggleAt < g.now + 30) g.sim.schedule(a, g.now + 30);
}

/** Partymates come down this close to the player (N3). */
export const MATE_REACH = 20;
/**
 * The player's partymates who come down the Stair as companions (N3): online, standing, close by, not walking back
 * from a fall, in party order, filling the spots invites left (ALLY_MAX in all).
 */
export function partyCompanions(g: Game, taken: AgentState[], at: { x: number; y: number }): AgentState[] {
  const P = g.sim.parties;
  const p = P?.playerParty;
  if (!p) return [];
  const out: AgentState[] = [];
  for (const id of p.members) {
    if (taken.length + out.length >= ALLY_MAX) break;
    if (isPlayerRef(id) || taken.some((a) => a.id === id)) continue;
    const a = g.sim.byId(id);
    if (!a || !a.online || !(a.hp > 0) || P.isWalkingBack(id) || dist(a.x, a.y, at.x, at.y) > MATE_REACH) continue;
    out.push(a);
  }
  return out;
}

/** Called by enterDelve: everyone who said yes comes down with the player, and partymates close by. */
export function alliesJoin(g: Game, run: DelveRun) {
  const asked = invitedAllies(g).filter((a) => a.task.kind !== 'rift' && !otherParty(g, a));
  // the player already stands on the floor: partymates are measured from the Stair's entrance up top
  const [ex, ey] = delveEntrance(run.over.world);
  const list = [...asked, ...partyCompanions(g, asked, { x: ex + 0.5, y: ey + 0.5 })];
  invited.set(g.actor, []);
  if (!list.length) return;
  run.allies = list.map((a) => {
    const maxHp = g.sim.stats(a)?.maxHp ?? 100;
    a.x = ex + 0.5;
    a.y = ey + 1.5;
    park(g, a);
    for (const m of run.over.monsters) if (m.target === a.id) m.target = null;
    return { id: a.id, x: g.p.x, y: g.p.y, hp: clamp(a.hp, 1, maxHp), maxHp, timer: 0.5, target: null, down: false, face: 1, moving: false, gold: 0, kills: 0, depth: run.depth, shards: 0 };
  });
  placeAllies(g);
  g.system(`${joinNames(list.map((a) => a.name))} ${list.length > 1 ? 'follow' : 'follows'} you down.`, '#9fd8ff');
}

/** On a new floor: companions step off the stair right behind the player. */
export function placeAllies(g: Game) {
  trail.set(g.actor, []);
  const run = g.delve;
  if (!run?.allies) return;
  run.allies.forEach((al, i) => {
    if (al.down) return;
    al.x = g.p.x + (i ? 0.7 : -0.7);
    al.y = g.p.y + 0.4;
    if (!g.world.walkable(Math.floor(al.x), Math.floor(al.y))) {
      al.x = g.p.x;
      al.y = g.p.y;
    }
    al.target = null;
    al.depth = Math.max(al.depth, run.depth);
  });
}

/** Monsters chasing a companion find them here. */
export function allyPos(g: Game, ref: Ref): { x: number; y: number } | null {
  return allyOf(g, ref) ?? null;
}

/** A monster's blow lands on a companion. Returns false when `ref` is not one (the overworld handles it). */
export function hurtAlly(g: Game, ref: Ref, dmg: number, m: Monster): boolean {
  if (!g.delve || g.world !== g.delve.floor.world) return false;
  const al = g.delve.allies?.find((x) => x.id === ref);
  if (!al) return false;
  if (al.down) return true;
  const a = g.sim.byId(al.id);
  const st = a ? g.sim.stats(a) : undefined;
  const armor = st?.armor ?? 0;
  al.hp -= Math.max(1, dmg * (1 - armor / (armor + 40 + m.level * 8)));
  g.floatSeen(al.x, al.y - 0.9, '-' + Math.round(dmg), '#ff9f6f');
  if (al.hp > 0) return true;
  al.down = true;
  al.hp = 0;
  al.target = null;
  for (const mm of g.monsters) if (mm.target === al.id) mm.target = null;
  if (a) {
    g.system(`${a.name} falls on depth ${g.delve!.depth} and limps back up the Stair.`, '#ff9f6f');
    g.say(a.name, g.r.pick(['I am out! keep going without me', 'down... I will crawl back up. good luck', `${m.name} got me. see you topside`]), 'party', '#9fd8ff');
  }
  return true;
}

/** A companion landed the killing blow: the party is credited, they learn from it. */
export function allyKilled(g: Game, ref: Ref, m: Monster): boolean {
  // only below: the overworld's upkeep runs while the run is still set, and a parked companion's kill up there is theirs
  if (!g.delve || g.world !== g.delve.floor.world) return false;
  const al = allyOf(g, ref);
  if (!al) return false;
  al.kills++;
  const a = g.sim.byId(al.id);
  if (a) g.sim.addXp(a, 'combat', Math.round(m.xp * 0.5));
  return true;
}

/** The player picks up gold below: each standing companion takes their cut. Returns what was taken. */
export function allyGoldCut(g: Game, gold: number): number {
  const up = g.delve?.allies?.filter((al) => !al.down) ?? [];
  if (!up.length || gold <= 0) return 0;
  let taken = 0;
  for (const al of up) {
    const cut = Math.floor(gold * ALLY_CUT);
    const a = g.sim.byId(al.id);
    if (!a || cut <= 0) continue;
    a.gold += cut;
    al.gold += cut;
    taken += cut;
  }
  return taken;
}

/** The warden falls: each standing companion pockets a splinter of their own now and then and says something. */
export function alliesOnWarden(g: Game, depth: number) {
  const up = g.delve?.allies?.filter((al) => !al.down) ?? [];
  for (const al of up) {
    const a = g.sim.byId(al.id);
    if (!a) continue;
    al.depth = Math.max(al.depth, depth);
    agentSpoils(g, a, 'warden', 1, depth);
    if (g.r.chance(0.35)) {
      a.bag.warden_shard = (a.bag.warden_shard ?? 0) + 1;
      al.shards++;
    }
  }
  const al = up.length ? g.r.pick(up) : null;
  const a = al && g.sim.byId(al.id);
  if (a && g.r.chance(0.6)) g.say(a.name, g.r.pick(['warden down! nice work', 'that one hit hard. stairs are open', `depth ${depth} cleared. onward?`, 'good fight. I am still standing']), 'party', '#9fd8ff');
}

/** Per-frame companion AI below: follow the player's footsteps, fight whatever fights the party. */
export function alliesTick(g: Game, dt: number) {
  const run = g.delve;
  if (!run?.allies?.length) return;
  const p = g.p;
  const steps = trail.get(g.actor) ?? [];
  const last = steps[steps.length - 1];
  if (!last || dist(last.x, last.y, p.x, p.y) > 0.5) {
    steps.push({ x: p.x, y: p.y });
    if (steps.length > 24) steps.shift();
  }
  trail.set(g.actor, steps);
  run.allies.forEach((al, i) => {
    if (al.down) return;
    const a = g.sim.byId(al.id);
    if (!a) {
      al.down = true;
      return;
    }
    park(g, a);
    const st = g.sim.stats(a);
    al.moving = false;
    al.timer -= dt;
    if (al.target && (al.target.dead || dist(al.target.x, al.target.y, p.x, p.y) > 9)) al.target = null;
    if (!al.target) {
      let best: Monster | null = null;
      let bd = 7;
      for (const m of g.monsters) {
        if (m.dead) continue;
        const d = dist(m.x, m.y, al.x, al.y);
        const engaged = isMe(g, m.target) || m.target === al.id || (m.target && isDelveAlly(g, m.target));
        if ((engaged || d < 3.5) && d < bd) {
          bd = d;
          best = m;
        }
      }
      al.target = best;
    }
    const pace = 4.2 * (1 + (st?.moveSpeed ?? 0) / 100);
    const speed = pace * dt;
    const step = (tx: number, ty: number) => {
      const d = dist(al.x, al.y, tx, ty);
      if (d < 0.05) return;
      const k = Math.min(1, speed / d);
      g.moveEntity(al, (tx - al.x) * k, (ty - al.y) * k);
      al.face = Math.sign(tx - al.x) || al.face;
      al.moving = true;
    };
    if (al.target) {
      const m = al.target;
      const reach = (st?.range ?? 1) + 0.3 + m.size * 0.3;
      // out of a leaper's mark, off a scorcher's embers (behaviors.ts)
      if (sidestep(g, al, pace, dt)) al.moving = true;
      else if (dist(al.x, al.y, m.x, m.y) > reach) step(m.x, m.y);
      else if (al.timer <= 0 && st) {
        al.timer = st.atkInterval;
        al.face = Math.sign(m.x - al.x) || al.face;
        const crit = g.r.chance(st.crit / 100);
        const dmg = st.dmg * ALLY_DMG * g.r.range(0.85, 1.15) * (crit ? 1 + st.critDmg / 100 : 1);
        if (st.weapon !== 'sword') g.projectiles.push({ x: al.x, y: al.y - 0.5, tx: m.x, ty: m.y - 0.4, t: 0, dur: 0.18, color: st.weapon === 'bow' ? '#e8d8a0' : '#9fd0ff', kind: st.weapon === 'bow' ? 'arrow' : 'bolt' });
        g.hitMonster(m, dmg, al.id, crit);
      }
    } else {
      // walk the player's footsteps, a pace or two behind (the second companion a little further back)
      const back = Math.max(0, steps.length - 3 - i * 2);
      const tgt = steps.length ? steps[back] : p;
      if (dist(al.x, al.y, p.x, p.y) > 1.6 + i * 0.6) step(tgt.x, tgt.y);
      if (al.hp < al.maxHp) al.hp = Math.min(al.maxHp, al.hp + al.maxHp * 0.02 * dt);
    }
    // lost behind a wall or a door: catch up
    if (dist(al.x, al.y, p.x, p.y) > 14) {
      al.x = p.x;
      al.y = p.y;
      al.target = null;
    }
  });
}

const OUT_LINES = [
  'back up from {w} with {p}. depth {d}, my cut came to {g}g',
  'good run down {w} with {p}: depth {d}, {k} kills, {g}g in my pocket',
  '{p} took me to depth {d} of {w}. fair cut too: {g}g',
];
const OUT_LINES_POOR = ['went down {w} with {p} to depth {d}. no coin, but what a fight', 'depth {d} with {p}. came back with bruises and stories'];
const OUT_LINES_DOWN = ['fell on depth {d} of {w} while {p} pressed on. next time I bring more bread', '{p} carried on without me after depth {d}. respect'];

/** The run ends (stairs or the player's fall): companions climb out at the entrance and talk about it. */
export function alliesLeave(g: Game, run: DelveRun, reason: 'stairs' | 'death') {
  const allies = run.allies ?? [];
  run.allies = [];
  trail.delete(g.actor);
  if (!allies.length) return;
  const [ex, ey] = delveEntrance(g.world);
  const where = run.sigil ? `the ${MAT[run.sigil]?.name ?? 'sigil'} road` : DELVE_NAME;
  allies.forEach((al, i) => {
    const a = g.sim.byId(al.id);
    if (!a) return;
    // the player's partymates stay with the party up top (Party 2.0); everyone else goes back to their own business
    const mate = !!g.sim.parties?.playerParty && g.sim.parties.partyOf(a.id) === g.sim.parties.playerParty;
    a.task = mate ? { kind: 'fight', until: g.now + 300 } : { kind: 'idle', until: 0 };
    a.x = ex + 0.5 + (i ? 1 : -1);
    a.y = ey + 1.5;
    if (!g.world.walkable(Math.floor(a.x), Math.floor(a.y))) {
      a.x = ex + 0.5;
      a.y = ey + 1.5;
    }
    const maxHp = g.sim.stats(a)?.maxHp ?? al.maxHp;
    a.hp = al.down ? Math.max(1, maxHp * 0.25) : clamp(al.hp, 1, maxHp);
    if (al.depth > (a.deepest ?? 0)) a.deepest = al.depth;
    // a shared descent brings people closer (more so for those who saw it through)
    adjustBond(a, refOf(g), al.down ? 2 : reason === 'death' ? 3 : 4 + Math.min(4, al.depth / 5));
    if (al.depth >= 5 && !al.down) g.sim.recordDeed(a, `Walked ${DELVE_NAME} to depth ${al.depth} at ${g.p.name}'s side`);
    if (g.sim.isQuiet || !a.online) return;
    const pool = al.down ? OUT_LINES_DOWN : al.gold > 0 ? OUT_LINES : OUT_LINES_POOR;
    const line = g.r
      .pick(pool)
      .split('{w}')
      .join(where)
      .split('{p}')
      .join(g.p.name)
      .split('{d}')
      .join(String(al.depth))
      .split('{g}')
      .join(String(al.gold))
      .split('{k}')
      .join(String(al.kills));
    g.sim.queueLine(a.name, line, 2 + i * 3);
  });
  if (reason === 'death') g.system('Your companions drag themselves back up the Stair.', '#9fd8ff');
}

const joinNames = (n: string[]) => (n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);
