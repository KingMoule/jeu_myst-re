import { agentSpoils, crewParts, playerSpoils } from './bookdrops';
import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { ELITE_MIN_LEVEL } from '../data/elites';
import { MAT, type Item } from '../data/items';
import { CAMP_KIND, CAMP_LINES, MONSTER, ZONES, type CampKind } from '../data/monsters';
import { UNIQUES } from '../data/uniques';
import { campActId } from '../data/quests';
import { ELITE_FANG, FANG_CHANCE } from '../data/talismans';
import { burrowed, guarding } from './behaviors';
import { actorOf, charOf } from './actor';
import { campFall, noteFell, noteFelled, type Fall } from './spoils';
import { fillLine, saidPlace } from './chatter';
import { applyElite, rollEliteMods } from './elites';
import { randomDrop } from './loot';
import { itemColor, makeUnique } from './sets';
import { ROAD_CAMP_ZONE, seenOnRoad } from './roundseen';
import { postAftermath } from './aftermath';
import type { Game, Monster, Ref } from './game';
import type { AgentState, GameState } from './state';
import type { Camp } from './world';
import { initBehavior } from './behaviors';

/**
 * Monster camps: a few sites per wild zone (world.ts placeCamps) each hold a small group and a tougher leader.
 * Clearing the whole camp is announced, leaves a cache by the banner for whoever did their share, and the camp
 * comes back after CAMP_RESPAWN. Adventurers strong enough sometimes set out to clear one.
 *
 * Saved: only GameState.camps (camp index -> world time it returns), optional. The live members are runtime.
 */

export const CAMP_COLOR = '#ffb35a';
/** World seconds before a cleared camp is held again (plus up to CAMP_RESPAWN_JITTER). */
export const CAMP_RESPAWN = 600;
export const CAMP_RESPAWN_JITTER = 300;
/** Share of the camp's total damage a fighter needs for the cache. */
const MIN_SHARE = 0.15;
/** Agent task ref marking "clearing a camp" (task kind stays 'fight'). */
export const CAMP_REF = 'camp';
const MAX_CLEARERS = 3;
const CALL_RANGE = 70;
/** World seconds between two crews setting out for a camp, realm-wide. */
export const CALL_GAP = 150;
/** Chance a camp's leader comes back as an elite (Monsters 4.0), and that an elite leader leaves its trophy. */
export const CAMP_ELITE_CHANCE = 0.3;
export const CAMP_TROPHY_CHANCE = 0.25;
/** Chance a muster has its kind's alternate member (CampKind.alt, Monsters 5.1) in place of the usual one. */
export const CAMP_ALT_CHANCE = 0.5;
const JOIN: Record<string, number> = { grinder: 0.25, hunter: 0.3, casual: 0.08, gatherer: 0.03, merchant: 0.02, crafter: 0.02 };

interface CampLive {
  members: Monster[];
  credit: Map<Ref, number>;
}

interface CampRuntime {
  live: Map<number, CampLive>;
  retask: number;
  cleared: number;
  /** Realm-wide pause between two crews setting out (keeps the chatter rare). */
  nextCallAt: number;
  /** Stale clearers from a save were freed (done on the first tick, so loading alone leaves the state untouched). */
  freed?: boolean;
}

const RUNTIME = new WeakMap<Game, CampRuntime>();

/**
 * The overworld's camps (none while the world is a Hollow Stair floor, whose World has no camps). The overworld's
 * upkeep runs while the player is below (world swapped in, g.delve still set): camps keep respawning then.
 * A chunked realm (the R1 gate walk): only the camps of its awake chunks (`world.camps` holds every one met, by index).
 */
function camps(g: Game): readonly Camp[] {
  return g.world.awakeCamps?.() ?? g.world.camps ?? [];
}

/** The name of the ground a camp holds, for the announcements (a chunked realm: its land, else the solo zone). */
const campWhere = (g: Game, c: Camp): string => g.world.placeName?.(c.x, c.y) ?? ZONES[c.zone].name;

/**
 * A chunked realm: these camps' chunks fell asleep. Their members leave (no rewards: nobody saw them go) and the camp
 * is no longer held; it fills again, whole, when its chunk wakes (a cleared one keeps its timer).
 */
export function sleepCamps(g: Game, ids: readonly number[]) {
  const rt = RUNTIME.get(g);
  if (!rt) return;
  let gone = false;
  for (const i of ids) {
    const l = rt.live.get(i);
    if (!l) continue;
    for (const m of l.members) if (!m.dead) (m.dead = true), (gone = true);
    rt.live.delete(i);
  }
  if (gone) g.monsters = g.monsters.filter((m) => !m.dead);
}

export function campRuntime(g: Game): CampRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { live: new Map(), retask: 0, cleared: 0, nextCallAt: g.now + CALL_GAP / 2 };
    RUNTIME.set(g, rt);
  }
  return rt;
}

export const campKind = (c: Camp): CampKind => CAMP_KIND[c.zone] ?? CAMP_KIND[1];

/** World time the camp is held again, 0/undefined if it is held now. */
export function campBackAt(s: GameState, i: number): number {
  return s.camps?.[i] ?? 0;
}

/** Is the camp held right now (its members alive)? */
export function campHeld(g: Game, i: number): boolean {
  const l = RUNTIME.get(g)?.live.get(i);
  return !!l && l.members.some((m) => !m.dead);
}

/** Fill a camp with its members and leader. */
export function spawnCamp(g: Game, c: Camp): CampLive {
  const rt = campRuntime(g);
  const k = campKind(c);
  const members: Monster[] = [];
  const place = (defId: string, level: number) => {
    const def = MONSTER[defId];
    const t = g.world.randomTileInZone(g.r, c.zone, { x: c.x, y: c.y, rad: 2 }) ?? [c.x, c.y + 1];
    const m = g.spawnLoose(def, level, t[0] + 0.5, t[1] + 0.5);
    m.camp = c.i;
    m.homeX = c.x + 0.5;
    m.homeY = c.y + 0.5;
    initBehavior(m);
    members.push(m);
    return m;
  };
  // Monsters 5.1: some musters swap one member for its alternate (same strength and drops). Own seeded stream.
  const alt = k.alt && campRng(g, c.i, 3).chance(CAMP_ALT_CHANCE) ? k.alt : null;
  for (const id of k.members) place(alt && id === alt.slot ? alt.id : id, c.level);
  // (a chunked realm's camp keeps its land's band, not its family's solo zone: Hollin Keep's lair is a forest camp at 36)
  const lead = place(k.leader, g.chunked ? c.level + 2 : Math.min(ZONES[c.zone].maxLevel + 2, c.level + 2));
  lead.leader = true;
  lead.name = k.leaderName;
  lead.hp = lead.maxHp = Math.round(lead.maxHp * 2.5);
  lead.dmg *= 1.3;
  lead.xp = Math.round(lead.xp * 2.5);
  lead.gold = Math.round(lead.gold * 3);
  lead.size = (lead.size || 1) * 1.25;
  // Some leaders come back as elites carrying their camp's trophy. Own seeded stream: the game's RNG is untouched.
  const er = campRng(g, c.i, 0);
  if (lead.level >= ELITE_MIN_LEVEL && er.chance(CAMP_ELITE_CHANCE)) {
    const { mods, title } = rollEliteMods(er);
    applyElite(lead, mods, title);
    // the leader buffs and the elite ones stack: tone the stack down (~x3.6 HP before modifiers)
    lead.hp = lead.maxHp = Math.round(lead.maxHp * 0.55);
    // a warded leader's shield follows the toned-down health (a fifth of it, as it regrows)
    if (lead.elite!.shield > 0) lead.elite!.shield = Math.round(lead.maxHp * 0.2);
    lead.dmg /= 1.15;
    lead.xp = Math.round(lead.xp / 2);
    lead.gold = Math.round(lead.gold / 2);
  }
  if (g.s.camps) delete g.s.camps[c.i];
  const live: CampLive = { members, credit: new Map() };
  rt.live.set(c.i, live);
  return live;
}

/** A small RNG stream per camp and moment (keeps the game's and the sim's streams where they were). */
function campRng(g: Game, i: number, salt: number): RNG {
  return new RNG((Math.imul(Math.floor(g.now * 10) + 1, 2654435761) ^ Math.imul(i + 1, 40503) ^ Math.imul(salt + 1, 97) ^ g.s.seed) >>> 0);
}

/** The camp trophy unique for a zone, if any. */
export const campTrophy = (zone: number) => UNIQUES.find((u) => u.campZone === zone);

/**
 * Crew tactics (Monsters 4.0): menders die first (their heals undo the crew's work), shield-bearers last (they are
 * flanked rather than faced). Keeps a fitting current target; one rng pick at most.
 */
export function campTarget(g: Game, alive: Monster[], cur: Monster | null): Monster | null {
  const open = alive.filter((m) => !burrowed(m));
  const pool = open.length ? open : alive;
  if (!pool.length) return null;
  const menders = pool.filter((m) => m.def.behavior === 'mend');
  if (menders.length) return cur && menders.includes(cur) ? cur : g.sim.r.pick(menders);
  if (cur && !cur.dead && alive.includes(cur)) return cur;
  const soft = pool.filter((m) => m.def.behavior !== 'shield');
  return g.sim.r.pick(soft.length ? soft : pool);
}

/**
 * Where a camp clearer should stand to strike a shield-bearer that is guarding against it (behind its guard), or
 * null when the blow would land anyway. The shield's own quarry cannot get round it: the others flank.
 */
export function flankSpot(g: Game, a: AgentState, m: Monster, range: number): [number, number] | null {
  if (m.def.behavior !== 'shield' || m.dead || m.target === a.id || !guarding(g, m, a.id)) return null;
  const t = m.target ? g.posOf(m.target) : null;
  const front = t ? Math.sign(t.x - m.x) || m.face || 1 : m.face || 1;
  const off = Math.max(1, Math.min(3, range - 0.5));
  const bx = Math.floor(m.x - front * off);
  for (const dy of [0, -1, 1]) {
    const by = Math.floor(m.y) + dy;
    if (g.world.walkable(bx, by)) return [bx, by];
  }
  return null;
}

/** Hook from the Game constructor: fill every camp that is not on its respawn timer. */
export function initCamps(g: Game) {
  const rt = campRuntime(g);
  for (const c of camps(g)) if (g.now >= campBackAt(g.s, c.i) && !rt.live.has(c.i)) spawnCamp(g, c);
}

/** A save made mid-clear comes back without its (runtime-only) camp: free the clearers (once, before any new call). */
function freeStale(g: Game, rt: CampRuntime) {
  if (rt.freed) return;
  rt.freed = true;
  for (const a of g.s.agents) if (a.task.ref === CAMP_REF) a.task = { kind: 'idle', until: 0 };
}

/** Hook from Game.worldTick: respawns and keeping clearers on their camp. */
export function campTick(g: Game, dt: number) {
  const rt = campRuntime(g);
  freeStale(g, rt);
  for (const c of camps(g)) {
    if (rt.live.has(c.i)) continue;
    if (g.now < campBackAt(g.s, c.i)) continue;
    spawnCamp(g, c);
    g.eachPlayer(() => {
      if (!g.delve && dist(g.p.x, g.p.y, c.x, c.y) < 30) g.toast(`The ${campKind(c).name} is held again.`, CAMP_COLOR);
    });
  }
  rt.retask -= dt;
  if (rt.retask > 0) return;
  rt.retask = 1;
  for (const a of g.sim.livePool()) {
    if (!a.online || a.task.ref !== CAMP_REF || a.task.kind !== 'fight') continue;
    const l = a.task.tx !== undefined ? rt.live.get(a.task.tx) : undefined;
    const alive = l?.members.filter((m) => !m.dead) ?? [];
    if (!alive.length) {
      a.task.ref = undefined;
      a.task.until = 0;
      continue;
    }
    const art = g.sim.rt.get(a.id);
    if (art) art.target = campTarget(g, alive, art.target && !art.target.dead && art.target.camp === a.task.tx ? art.target : null);
  }
}

function agentSay(g: Game, a: AgentState, lines: string[], vars: Record<string, string>) {
  if (g.sim.isQuiet || !a.online) return;
  const drawn = g.sim.r.pick(lines);
  // (the words are the chat's, the sim's own draw stays: chatter.ts)
  const text = fillLine(g.sim.chatter.words.pick(lines) ?? drawn, { ...vars, zone: saidPlace(vars.zone ?? '') });
  a.lastChat = g.now;
  g.say(a.name, text, 'world');
}

const fitFor = (g: Game, a: AgentState, level: number) =>
  a.online && a.hp > 0 && g.sim.combatLevel(a) >= level + 2 && !g.sim.rt.get(a.id)?.crafting && a.task.kind !== 'rift' && a.task.ref !== 'worldboss';

/** Hook from Sim.chooseTask: a strong enough adventurer near a held camp may set out to clear it (with friends). */
export function campCall(g: Game, a: AgentState): boolean {
  const rt = RUNTIME.get(g);
  if (!rt || g.now < rt.nextCallAt || !g.sim.r.chance(JOIN[a.personality] ?? 0.02)) return false;
  freeStale(g, rt);
  let best: Camp | null = null;
  let bd = CALL_RANGE;
  for (const c of camps(g)) {
    if (!campHeld(g, c.i) || !fitFor(g, a, c.level)) continue;
    const d = dist(a.x, a.y, c.x, c.y);
    if (d < bd) (bd = d), (best = c);
  }
  if (!best) return false;
  const c = best;
  if (g.sim.agents.some((b) => b.online && b.task.ref === CAMP_REF && b.task.tx === c.i)) return false;
  rt.nextCallAt = g.now + CALL_GAP;
  const crew = [a];
  for (const b of g.sim.online()) {
    if (crew.length >= MAX_CLEARERS) break;
    if (b === a || b.task.ref || !fitFor(g, b, c.level) || dist(b.x, b.y, a.x, a.y) > 25) continue;
    if (g.sim.r.chance(0.5)) crew.push(b);
  }
  const live = rt.live.get(c.i)!.members.filter((m) => !m.dead);
  for (const b of crew) {
    b.task = { kind: 'fight', ref: CAMP_REF, tx: c.i, until: g.now + 300 };
    const art = g.sim.rt.get(b.id);
    if (art) {
      art.target = campTarget(g, live, null);
      art.node = null;
      art.path = [];
    }
  }
  const k = campKind(c);
  agentSay(g, a, CAMP_LINES.call, { camp: k.name, zone: campWhere(g, c), leader: k.leaderName });
  return true;
}

/** Death hook from Game.killMonster for a camp member: bank who hurt it, clear the camp when it is the last. */
export function onCampDeath(g: Game, m: Monster) {
  const rt = RUNTIME.get(g);
  const i = m.camp;
  if (!rt || i === undefined) return;
  const l = rt.live.get(i);
  if (!l || !l.members.includes(m)) return;
  for (const [ref, v] of m.contrib) if (Number.isFinite(v) && v > 0) l.credit.set(ref, (l.credit.get(ref) ?? 0) + v);
  if (l.members.every((o) => o.dead)) clearCamp(g, i, l);
}

/** `felled`: the beasts adventurers felled: those they did the most to, or in the catch-up all that stood. */
function clearCamp(g: Game, i: number, l: CampLive, felled = l.members.filter((m) => byAdventurers(g, m))) {
  const rt = campRuntime(g);
  rt.live.delete(i);
  rt.cleared++;
  const c = g.world.camps[i];
  const k = campKind(c);
  (g.s.camps ??= {})[i] = g.now + CAMP_RESPAWN + g.r.range(0, CAMP_RESPAWN_JITTER);
  for (const a of g.sim.agents)
    if (a.task.ref === CAMP_REF && a.task.tx === i) {
      a.task.ref = undefined;
      a.task.until = 0;
    }
  crewParts(g, felled, l.credit);
  const total = [...l.credit.values()].reduce((s, v) => s + v, 0) || 1;
  const winners = [...l.credit.entries()].filter(([, v]) => v / total >= MIN_SHARE).sort((a, b) => b[1] - a[1]);
  const nameOf = (id: Ref) => {
    const pa = actorOf(g, id);
    return pa ? charOf(g, pa).name : g.sim.byId(id)?.name ?? 'a stranger';
  };
  const zn = campWhere(g, c);
  const lead = l.members.find((m) => m.leader) ?? l.members[0];
  const fallen = lead?.elite ? `${lead.name}, the elite ${k.leaderName},` : k.leaderName;
  if (!g.sim.isQuiet) g.say('', `The ${k.name} in ${zn} has been cleared${winners.length ? ` by ${winners.slice(0, 3).map(([id]) => nameOf(id)).join(', ')}` : ''}. ${fallen} has fallen.`, 'event', CAMP_COLOR);
  const fall = campFall(k.zone);
  if (lead?.elite && winners.length) dropTrophy(g, c, k, lead, winners[0][0], fall);
  postAftermath(g, 'camp', c.zone, k.name);
  const talkers: AgentState[] = [];
  for (const [id] of winners) {
    const gold = Math.round((lead?.gold ?? 10) * g.r.range(1.5, 2.5));
    const qty = g.r.int(k.cache.min, k.cache.max);
    // S3.6b: every player who did their share is paid as an adventurer is, a whole cache each, theirs alone (`lootOwner`)
    const pa = actorOf(g, id);
    if (pa) {
      g.withActor(pa, () => {
        const bx = c.x + 0.5;
        const by = c.y + 1.2;
        noteFelled(g, fall, gold);
        g.fallen = fall;
        g.dropLoot(bx, by, null, gold);
        g.dropLoot(bx + g.r.range(-0.4, 0.4), by + 0.2, { kind: 'mat', id: k.cache.mat, qty }, 0);
        playerSpoils(g, `camp:${k.zone}`, bx, by);
        if (g.r.chance(0.6)) g.dropLoot(bx + g.r.range(-0.5, 0.5), by + 0.3, { kind: 'item', item: randomDrop(g.r, c.level + 2, g.stats.magicFind, 0.6) }, 0);
        g.fallen = null;
        g.p.stats.camps = (g.p.stats.camps ?? 0) + 1;
        g.act('camp', campActId(k.zone));
        g.toast(`Camp cleared: ${k.name}! ${k.leaderName}'s cache lies by the banner.`, CAMP_COLOR);
        g.say('', `${k.leaderName}'s cache: ${gold}g and ${qty} ${MAT[k.cache.mat].name}, by the camp's banner.`, 'loot', CAMP_COLOR);
      });
    } else {
      const a = g.sim.byId(id);
      if (!a) continue;
      g.credit(a.id, gold, 'camp cache');
      g.ledger('in', 'camp cache', gold);
      a.bag[k.cache.mat] = (a.bag[k.cache.mat] ?? 0) + qty;
      agentSpoils(g, a, `camp:${k.zone}`);
      g.sim.recordDeed(a, `Cleared the ${k.name} in ${zn}.`);
      if (k.zone === ROAD_CAMP_ZONE) seenOnRoad(g, 'rime', a.name);
      if (a.online) talkers.push(a);
    }
  }
  if (talkers.length) agentSay(g, g.sim.r.pick(talkers), CAMP_LINES.clear, { camp: k.name, zone: zn, leader: k.leaderName });
}

/** An elite leader may leave its camp's trophy to the crew's top fighter (one roll per clear). */
function dropTrophy(g: Game, c: Camp, k: CampKind, lead: Monster, top: Ref, fall: Fall): Item | null {
  const def = campTrophy(c.zone);
  const r = campRng(g, c.i, 1);
  if (!def || !r.chance(CAMP_TROPHY_CHANCE)) return null;
  const it = makeUnique(r, def, Math.max(def.minIlvl, lead.level + 1));
  const pa = actorOf(g, top);
  if (pa) {
    g.withActor(pa, () => {
      noteFelled(g, fall, 0);
      noteFell(g, fall, { kind: 'item', item: it });
      g.dropLoot(c.x + 0.5, c.y + 1.6, { kind: 'item', item: it }, 0);
      g.toast(`${k.leaderName}'s trophy: ${it.name}!`, itemColor(it));
      g.say('', `${lead.name} dropped its camp's trophy: [${it.name}].`, 'loot', itemColor(it));
    });
    return it;
  }
  const a = g.sim.byId(top);
  if (!a) return null;
  g.sim.recordDeed(a, `Took [${it.name}] from ${lead.name}, the elite ${k.leaderName}.`);
  if (a.online && !g.sim.isQuiet) g.say('', `${a.name} took the trophy of the ${k.name}: [${it.name}]!`, 'loot', itemColor(it));
  g.giveItem(a.id, it);
  return it;
}

/** World seconds of absence per expected crew setting out, realm-wide, in the offline catch-up. */
export const COARSE_CLEAR_EVERY = 1200;

/**
 * Offline catch-up step (Sim.catchUpSteps): camps come back on their timers and, now and then, a crew of fitting
 * adventurers clears one (gold, cache, combat XP, deeds, an elite leader's trophy). Coarse and silent; its own rng.
 */
export function campCoarse(g: Game, step: number) {
  const list = camps(g);
  if (!list.length) return;
  const rt = campRuntime(g);
  rt.freed = true; // the catch-up resets every task itself
  for (const c of list) if (!rt.live.has(c.i) && g.now >= campBackAt(g.s, c.i)) spawnCamp(g, c);
  if (g.now < rt.nextCallAt) return;
  const r = campRng(g, list.length, 2);
  if (!r.chance(Math.min(1, step / COARSE_CLEAR_EVERY))) return;
  const held = list.filter((c) => campHeld(g, c.i));
  if (!held.length) return;
  const c = r.pick(held);
  const crew: AgentState[] = [];
  for (const a of g.sim.agents) {
    if (crew.length >= MAX_CLEARERS) break;
    if (a.online && a.hp > 0 && g.sim.combatLevel(a) >= c.level + 2 && r.chance(0.5)) crew.push(a);
  }
  if (!crew.length) return;
  rt.nextCallAt = g.now + CALL_GAP;
  const l = rt.live.get(c.i)!;
  // an elite leader may leave its fang for the Trophy Lodge (Talismanry 2), as a live kill would
  if (l.members.some((m) => m.leader && m.elite && !m.dead) && r.chance(FANG_CHANCE)) crew[0].bag[ELITE_FANG] = (crew[0].bag[ELITE_FANG] ?? 0) + 1;
  let xp = 0;
  const felled = l.members.filter((m) => !m.dead);
  for (const m of l.members) {
    if (!m.dead) xp += m.xp;
    m.dead = true;
  }
  g.monsters = g.monsters.filter((m) => !m.dead);
  l.credit.clear();
  for (const a of crew) {
    l.credit.set(a.id, 1);
    g.sim.grantXp(a, 'combat', xp / crew.length);
  }
  clearCamp(g, c.i, l, felled);
}

function byAdventurers(g: Game, m: Monster): boolean {
  let best = 0;
  let who = '';
  for (const [ref, v] of m.contrib) if (v > best) (best = v), (who = ref);
  return !!who && !!g.sim.byId(who);
}

/** Load-time repair of GameState.camps: finite timers only, none absurdly far in the future. */
export function repairCamps(raw: any) {
  if (raw.camps === undefined) return;
  if (!raw.camps || typeof raw.camps !== 'object' || Array.isArray(raw.camps)) {
    delete raw.camps;
    return;
  }
  const t = Number.isFinite(raw.time) ? raw.time : 0;
  for (const key of Object.keys(raw.camps)) {
    const v = raw.camps[key];
    if (!/^\d+$/.test(key) || !Number.isFinite(v)) delete raw.camps[key];
    else if (v > t + CAMP_RESPAWN + CAMP_RESPAWN_JITTER) raw.camps[key] = t + CAMP_RESPAWN;
  }
}

/** Drop respawn timers of camps the (overworld) map no longer has: camp indexes are 0..n-1. */
export function pruneCampTimers(s: GameState, n: number) {
  if (!s.camps) return;
  for (const key of Object.keys(s.camps)) if (!(Number(key) < n)) delete s.camps[key];
}

/** One line for the camp badge. */
export function campLabel(g: Game, c: Camp): string {
  const k = campKind(c);
  const l = RUNTIME.get(g)?.live.get(c.i);
  if (!l) return `${k.name} (cleared)`;
  const n = l.members.filter((m) => !m.dead).length;
  const elite = l.members.some((m) => m.leader && m.elite && !m.dead);
  return `${k.name} · Lv ${c.level} · ${n} left${elite ? ' · elite leader' : ''}`;
}
