import { agentSpoils, playerSpoils } from './bookdrops';
import { RNG } from '../core/rng';
import { clamp, dist } from '../core/util';
import { ZONES, monsterStats } from '../data/monsters';
import { WB_COLOR, WB_LINES, WB_TROPHY, WORLD_BOSS, WORLD_BOSSES, type WorldBossDef } from '../data/worldbosses';
import { HORN_DROP } from '../data/talismans';
import { makeItem, randomDrop } from './loot';
import { postAftermath } from './aftermath';
import { actorOf, charOf, isPlayerRef } from './actor';
import type { Game, Monster, Ref } from './game';
import type { AgentState, GameState } from './state';

/**
 * World bosses: on a fixed world-time schedule a colossal foe wakes in one of the wild zones (zones rotate).
 * Adventurers converge on it, it telegraphs big area attacks, and if it falls every real contributor gets a
 * boosted loot roll and a Colossus Heartstone. Unbeaten, it leaves after WB_STAY seconds.
 *
 * Only the schedule cursor and a short kill log are saved (GameState.worldBoss, optional); the live boss is
 * runtime-only, like rifts' monsters. Offline catch-up resolves missed bosses coarsely (agents only).
 */

/** One boss per slot of world time; the spawn is jittered inside the slot so gaps run ~40-60 minutes. */
export const WB_SLOT = 3000;
export const WB_JITTER = 600;
/** How long an unbeaten boss stays before leaving. */
export const WB_STAY = 900;
/** Advance warning in chat before a boss wakes. */
export const WB_WARN = 300;
/** Agent task ref marking "fighting the world boss" (task kind stays 'fight', so parties keep working). */
export const WB_REF = 'worldboss';
/** Damage share of max HP needed to count as a contributor... */
export const WB_MIN_SHARE = 0.01;
/** ...or this many ordinary monsters' worth of HP at the boss's level, whichever is lower (keeps it fair in big crowds). */
const WB_MIN_MOBS = 3;

export function contributorMin(maxHp: number, level: number): number {
  return Math.min(maxHp * WB_MIN_SHARE, monsterStats(level, { hpMul: 1, dmgMul: 1 }).hp * WB_MIN_MOBS);
}
const KILL_LOG = 12;

export interface WorldBossKill {
  t: number;
  boss: string;
  zone: number;
  /** Names of the top damage dealers (best first). */
  top: string[];
  /** Number of rewarded contributors. */
  n: number;
  offline?: boolean;
}

/** Saved part (GameState.worldBoss). */
export interface WorldBossSave {
  /** Last schedule slot already handled (spawned, resolved offline or skipped). */
  done: number;
  kills: WorldBossKill[];
}

export interface Telegraph {
  kind: 'slam' | 'nova';
  name: string;
  x: number;
  y: number;
  r: number;
  start: number;
  /** World time of impact. */
  at: number;
  dmg: number;
  color: string;
  /** Set once resolved; the impact flash lingers briefly for the renderer. */
  hit?: boolean;
}

interface WBRuntime {
  boss: Monster | null;
  def: WorldBossDef | null;
  slot: number;
  leavesAt: number;
  tele: Telegraph[];
  nextAtk: number;
  retask: number;
  warned: number;
  enraged: boolean;
}

const RUNTIME = new WeakMap<Game, WBRuntime>();

export function wbRuntime(g: Game): WBRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { boss: null, def: null, slot: -1, leavesAt: 0, tele: [], nextAtk: 0, retask: 0, warned: -1, enraged: false };
    RUNTIME.set(g, rt);
    // a save made mid-fight comes back without its (runtime-only) boss: free anyone still marching to it
    for (const a of g.s.agents) if (a.task.ref === WB_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

export function ensureWorldBoss(s: GameState): WorldBossSave {
  const w = (s.worldBoss ??= { done: Math.floor(s.time / WB_SLOT) - 1, kills: [] });
  if (!Number.isFinite(w.done)) w.done = Math.floor(s.time / WB_SLOT) - 1;
  if (!Array.isArray(w.kills)) w.kills = [];
  return w;
}

export const slotDef = (slot: number): WorldBossDef => WORLD_BOSSES[((slot % WORLD_BOSSES.length) + WORLD_BOSSES.length) % WORLD_BOSSES.length];

const slotRng = (seed: number, slot: number) => new RNG((seed ^ Math.imul(slot + 1, 0x9e3779b1)) >>> 0);

/** World time at which the boss of a slot wakes (deterministic for a world seed). */
export function slotStart(seed: number, slot: number): number {
  return slot * WB_SLOT + Math.floor(slotRng(seed, slot).range(0, WB_JITTER));
}

/** The live boss, if any. */
export function activeWorldBoss(g: Game): { boss: Monster; def: WorldBossDef; leavesAt: number } | null {
  const rt = wbRuntime(g);
  return rt.boss && !rt.boss.dead && rt.def ? { boss: rt.boss, def: rt.def, leavesAt: rt.leavesAt } : null;
}

/** The next scheduled boss (for the UI countdown). */
export function nextWorldBoss(g: Game): { def: WorldBossDef; at: number } {
  const w = ensureWorldBoss(g.s);
  let slot = Math.max(w.done + 1, Math.floor(g.now / WB_SLOT));
  while (slotStart(g.s.seed, slot) + WB_STAY - 120 <= g.now) slot++;
  return { def: slotDef(slot), at: slotStart(g.s.seed, slot) };
}

export function telegraphs(g: Game): readonly Telegraph[] {
  return wbRuntime(g).tele;
}

/** A spot near one of the zone's monster camps (deterministic per slot). */
function spotFor(g: Game, slot: number, def: WorldBossDef): [number, number] {
  // a chunked realm: the boss wakes in its lair (map2 R1.9; the schedule there waits for the realm's clock, R2)
  const lair = g.world.lairOf?.(def.id);
  if (lair) return [lair.x, lair.y];
  const r = slotRng(g.s.seed ^ 0x51ed, slot);
  const w = g.world;
  const sps = w.spawners.filter((s) => w.zoneAt(s.x, s.y) === def.zone && !s.def.nests);
  const sp = sps.length ? r.pick(sps) : w.spawners[0];
  return w.randomTileInZone(r, def.zone, { x: sp.x, y: sp.y, rad: 3 }) ?? [sp.x, sp.y];
}

const bossLevel = (def: WorldBossDef) => ZONES[def.zone].maxLevel;
const minJoinLevel = (def: WorldBossDef) => bossLevel(def) - 10;

/** Seconds the crowd able to answer should need to bring the boss down (walking and dying not counted). */
const WB_FIGHT_SECONDS = 150;

/**
 * Max HP: never below a big fixed pool, and scaled to the damage of the adventurers able to answer the call, so
 * a veteran realm does not melt a first-zone colossus in seconds.
 */
export function wbMaxHp(level: number, crowdDps: number): number {
  const base = monsterStats(level, { hpMul: 70, dmgMul: 1 }).hp;
  return Math.round(Number.isFinite(crowdDps) ? Math.max(base, crowdDps * WB_FIGHT_SECONDS) : base);
}

function agentDps(g: Game, a: AgentState): number {
  const s = g.sim.stats(a);
  return s.dmg / s.atkInterval;
}

function crowdDps(g: Game, def: WorldBossDef): number {
  return g.sim
    .online()
    .filter((a) => g.sim.combatLevel(a) >= minJoinLevel(def))
    .reduce((s, a) => s + agentDps(g, a) * (JOIN[a.personality] ?? 0.2), 0);
}

function bossXp(level: number) {
  return monsterStats(level, { hpMul: 1, dmgMul: 1 }).xp * 30;
}
function bossGold(level: number) {
  return monsterStats(level, { hpMul: 1, dmgMul: 1 }).gold * 40;
}

// ------------------------------------------------------------------ live

/** Hook from Game.worldTick. */
export function worldBossTick(g: Game, dt: number) {
  const w = ensureWorldBoss(g.s);
  const rt = wbRuntime(g);
  const now = g.now;
  // telegraph impact flashes fade out even after the fight
  rt.tele = rt.tele.filter((t) => !t.hit || now - t.at < 0.5);
  if (rt.boss) {
    if (rt.boss.dead) return clearBoss(g);
    if (now >= rt.leavesAt) return escape(g);
    liveFight(g, rt, dt);
    return;
  }
  const cur = Math.floor(now / WB_SLOT);
  if (cur <= w.done) return;
  const at = slotStart(g.s.seed, cur);
  if (now >= at) {
    w.done = cur;
    if (now < at + WB_STAY - 120) spawnWorldBoss(g, cur, at + WB_STAY);
  } else if (at - now <= WB_WARN && rt.warned !== cur) {
    rt.warned = cur;
    g.say('', `The ground trembles in ${ZONES[slotDef(cur).zone].name}... something enormous is waking.`, 'event', WB_COLOR);
  }
}

export function spawnWorldBoss(g: Game, slot: number, leavesAt: number): Monster {
  const rt = wbRuntime(g);
  const def = slotDef(slot);
  const level = bossLevel(def);
  const [x, y] = spotFor(g, slot, def);
  const st = monsterStats(level, { hpMul: 1, dmgMul: 1.6 });
  const m = g.spawnBoss(x + 0.5, y + 0.5, level, def.name, def.color, def.accent);
  m.def = { ...m.def, id: def.id, name: def.name, shape: def.shape, aggro: 6, speed: 1.4, drops: [{ id: WB_TROPHY, chance: 1, min: 1, max: 1 }, HORN_DROP] };
  m.maxHp = m.hp = wbMaxHp(level, crowdDps(g, def));
  m.dmg = st.dmg;
  m.armor = Math.round(st.armor * 1.3);
  m.xp = bossXp(level);
  m.gold = bossGold(level);
  m.size = 2.4;
  m.worldBoss = def.id;
  Object.assign(rt, { boss: m, def, slot, leavesAt, tele: [], nextAtk: g.now + 6, retask: 0, enraged: false });
  const zone = ZONES[def.zone].name;
  g.say('', `${def.name}, ${def.epithet}, stirs in ${zone}! (Level ${level})`, 'event', WB_COLOR);
  g.toast(`World boss: ${def.name} stirs in ${zone}!`, WB_COLOR);
  g.emit('sfx', 'rift');
  // the call goes out: fighters drop what they are doing
  const joined: AgentState[] = [];
  for (const a of g.sim.online()) if (a.task.kind !== 'rift' && callToBoss(g, a, 1)) joined.push(a);
  const herald = joined.length ? g.sim.r.pick(joined) : null;
  if (herald) agentSay(g, herald, g.sim.r.pick(WB_LINES.spawn), def);
  return m;
}

function agentSay(g: Game, a: AgentState, tpl: string, def: WorldBossDef) {
  if (g.sim.isQuiet || !a.online) return;
  a.lastChat = g.now;
  g.say(a.name, tpl.split('{boss}').join(def.name).split('{zone}').join(ZONES[def.zone].name), 'world');
}

const JOIN: Record<string, number> = { grinder: 0.85, hunter: 0.8, casual: 0.45, merchant: 0.15, gatherer: 0.1, crafter: 0.1 };

/** Maybe send an agent to the boss. Returns true if it took the task. */
function callToBoss(g: Game, a: AgentState, mul: number): boolean {
  const rt = wbRuntime(g);
  const m = rt.boss;
  if (!m || m.dead || !rt.def || g.now > rt.leavesAt - 60) return false;
  if (g.sim.combatLevel(a) < minJoinLevel(rt.def)) return false;
  const art = g.sim.rt.get(a.id);
  if (art?.crafting) return false;
  if (!g.sim.r.chance((JOIN[a.personality] ?? 0.2) * mul)) return false;
  assign(g, a);
  // a party follows its member to the fight
  const p = g.sim.parties.partyOf(a.id);
  if (p && p.goal !== 'rift') {
    p.focus = m;
    p.goal = 'elite';
    for (const id of p.members) {
      const b = isPlayerRef(id) ? null : g.sim.byId(id);
      if (b && b !== a && b.online && b.task.ref !== WB_REF && !g.sim.rt.get(b.id)?.crafting) assign(g, b);
    }
  }
  return true;
}

function assign(g: Game, a: AgentState) {
  const rt = wbRuntime(g);
  a.task = { kind: 'fight', ref: WB_REF, until: rt.leavesAt };
  const art = g.sim.rt.get(a.id);
  if (art) {
    art.target = rt.boss;
    art.node = null;
    art.path = [];
  }
}

/** Hook from Sim.chooseTask: agents picking a new task may answer the call. */
export function worldBossCall(g: Game, a: AgentState): boolean {
  return !!wbRuntime(g).boss && callToBoss(g, a, 0.8);
}

function liveFight(g: Game, rt: WBRuntime, dt: number) {
  const m = rt.boss!;
  const def = rt.def!;
  const now = g.now;
  // keep answering agents locked on the boss (they may have been distracted by a passing wolf)
  rt.retask -= dt;
  if (rt.retask <= 0) {
    rt.retask = 1;
    for (const a of g.sim.agents) {
      if (!a.online || a.task.ref !== WB_REF || a.task.kind !== 'fight') continue;
      const art = g.sim.rt.get(a.id);
      if (art && art.target !== m && (!art.target || art.target.dead || dist(a.x, a.y, art.target.x, art.target.y) > 6)) art.target = m;
    }
  }
  if (!rt.enraged && m.hp < m.maxHp * 0.3) {
    rt.enraged = true;
    g.say('', `${def.name} is enraged! Its blows come faster.`, 'event', WB_COLOR);
  }
  // telegraphed attacks once someone is fighting it
  if (now >= rt.nextAtk && m.contrib.size > 0) {
    rt.nextAtk = now + (rt.enraged ? 4.5 : 7) + g.r.range(0, 2);
    const near: { x: number; y: number }[] = [];
    for (const a of g.roster) {
      const c = charOf(g, a);
      if (!a.rt.delve && dist(c.x, c.y, m.x, m.y) < 9) near.push(c);
    }
    for (const a of g.sim.agents) if (a.online && a.hp > 0 && dist(a.x, a.y, m.x, m.y) < 9) near.push(a);
    if (near.length) {
      const nova = g.r.chance(0.35);
      const t = nova ? m : g.r.pick(near);
      rt.tele.push({ kind: nova ? 'nova' : 'slam', name: nova ? def.nova : def.slam, x: t.x, y: t.y, r: nova ? 3.6 : 1.9, start: now, at: now + (nova ? 2.4 : 1.8), dmg: m.dmg * (nova ? 1.8 : 2.4), color: def.accent });
    }
  }
  for (const t of rt.tele) {
    if (t.hit || now < t.at) continue;
    t.hit = true;
    g.addFx('quake', t.x, t.y);
    for (const a of g.roster) {
      const c = charOf(g, a);
      if (!a.rt.delve && dist(c.x, c.y, t.x, t.y) < t.r) g.withActor(a, () => g.hurtPlayer(t.dmg, m.level, `${def.name}'s ${t.name}`));
    }
    // adventurers read the ground too: most step out in time
    for (const a of g.sim.agents) if (a.online && a.hp > 0 && dist(a.x, a.y, t.x, t.y) < t.r && !g.sim.r.chance(0.55)) g.sim.hurtAgent(a.id, t.dmg, m);
  }
}

function releaseAgents(g: Game) {
  for (const a of g.sim.agents)
    if (a.task.ref === WB_REF) {
      a.task.ref = undefined;
      a.task.until = 0;
    }
}

function clearBoss(g: Game) {
  const rt = wbRuntime(g);
  rt.boss = null;
  rt.tele = [];
  releaseAgents(g);
}

function escape(g: Game) {
  const rt = wbRuntime(g);
  const def = rt.def!;
  rt.boss!.dead = true;
  g.say('', `${def.name} sinks back into ${ZONES[def.zone].name}, unbeaten.`, 'event', '#b0a090');
  const fighters = g.sim.agents.filter((a) => a.online && a.task.ref === WB_REF);
  if (fighters.length) agentSay(g, g.sim.r.pick(fighters), g.sim.r.pick(WB_LINES.escape), def);
  clearBoss(g);
}

// ------------------------------------------------------------------ rewards

interface BossKillInfo {
  def: WorldBossDef;
  level: number;
  xp: number;
  gold: number;
}

function rewardAgent(g: Game, a: AgentState, k: BossKillInfo, share: number, top: boolean) {
  const sim = g.sim;
  const drops = [{ id: WB_TROPHY, chance: 1, min: top ? 2 : 1, max: top ? 2 : 1 }, { ...HORN_DROP, chance: top ? 0.6 : HORN_DROP.chance / 2 }];
  sim.rewardAgentKill(a, k.level, k.xp * clamp(0.25 + share * 2, 0.25, 1), Math.round(k.gold * clamp(0.3 + share * 2, 0.3, 1.5)), drops, k.def.name, true);
  agentSpoils(g, a, k.def.id);
  // the boosted world-boss roll on top of the usual boss drop
  const it = randomDrop(sim.r, k.level + 2, sim.stats(a).magicFind, 2.5);
  if (it.rarity > a.bestDrop) a.bestDrop = it.rarity;
  sim.receiveItem(a, it);
  sim.recordDeed(a, `Helped fell the world boss ${k.def.name}.`);
}

/** Death hook from Game.killMonster for world bosses. */
export function onWorldBossDeath(g: Game, m: Monster, _killer: Ref) {
  const def = WORLD_BOSS[m.worldBoss!];
  if (!def) return;
  const zone = ZONES[def.zone].name;
  const ranked = [...m.contrib.entries()].sort((a, b) => b[1] - a[1]);
  const total = ranked.reduce((s, [, v]) => s + v, 0) || 1;
  const nameOf = (id: Ref) => {
    const pa = actorOf(g, id);
    return pa ? charOf(g, pa).name : g.sim.byId(id)?.name ?? 'a stranger';
  };
  g.say('', `${def.name} has fallen in ${zone}!`, 'event', WB_COLOR);
  if (ranked.length) g.say('', `Top damage on ${def.name}: ${ranked.slice(0, 3).map(([id, v]) => `${nameOf(id)} (${Math.round((v / total) * 100)}%)`).join(', ')}`, 'event', '#ffd28a');
  g.sim.guilds.onWorldBoss(def.name, ranked);
  const min = contributorMin(m.maxHp, m.level);
  const contributors = ranked.filter(([, v]) => v >= min);
  const k: BossKillInfo = { def, level: m.level, xp: m.xp, gold: m.gold };
  contributors.forEach(([id, v], i) => {
    const share = v / total;
    const pa = actorOf(g, id);
    if (pa) {
      g.withActor(pa, () => {
        g.rewardPlayerKill(m, 0.5);
        g.p.stats.worldBosses = (g.p.stats.worldBosses ?? 0) + 1;
        // guaranteed Rare-or-better spoil, plus extra heartstones for the top three
        let it = randomDrop(g.r, m.level + 2, g.stats.magicFind, 2.5);
        if (it.rarity < 2) it = makeItem(g.r, it.base, it.tier, it.ilvl, 2);
        g.dropLoot(m.x + g.r.range(-0.8, 0.8), m.y + g.r.range(-0.8, 0.8), { kind: 'item', item: it }, 0);
        if (i < 3) g.dropLoot(m.x + g.r.range(-0.5, 0.5), m.y + g.r.range(-0.5, 0.5), { kind: 'mat', id: WB_TROPHY, qty: 1 }, 0);
        playerSpoils(g, def.id, m.x, m.y);
        g.say('', `You earned a share of ${def.name}'s spoils (${Math.round(share * 100)}% of the damage).`, 'loot', WB_COLOR);
        g.toast(`${def.name} defeated! Spoils dropped.`, WB_COLOR);
        g.act('boss', def.id, 1, i < 3 ? 'top' : undefined);
      });
    } else if (isPlayerRef(id)) {
      // a player who left before the kill: nothing to pay
    } else {
      const a = g.sim.byId(id);
      if (a) rewardAgent(g, a, k, share, i < 3);
    }
  });
  for (const [id] of ranked) {
    const pa = actorOf(g, id);
    if (pa && !contributors.some(([c]) => c === id)) g.withActor(pa, () => g.say('', `You did not deal enough damage to ${def.name} to earn a share of the spoils.`, 'system'));
  }
  recordKill(g, def, ranked.slice(0, 3).map(([id]) => nameOf(id)), contributors.length, false);
  // contributors talk about it (real event)
  const talkers = contributors.map(([id]) => (isPlayerRef(id) ? null : g.sim.byId(id))).filter((a): a is AgentState => !!a && a.online);
  if (talkers[0] && ranked[0][0] === talkers[0].id && g.r.chance(0.5)) agentSay(g, talkers[0], g.r.pick(WB_LINES.top), def);
  else if (talkers.length) agentSay(g, g.r.pick(talkers), g.r.pick(WB_LINES.kill), def);
  g.emit('sfx', 'kill');
  clearBoss(g);
}

function recordKill(g: Game, def: WorldBossDef, top: string[], n: number, offline: boolean) {
  const w = ensureWorldBoss(g.s);
  w.kills.unshift({ t: Math.round(g.now), boss: def.id, zone: def.zone, top, n, ...(offline ? { offline: true } : {}) });
  if (w.kills.length > KILL_LOG) w.kills.length = KILL_LOG;
  postAftermath(g, 'boss', def.zone, def.name);
}

// ------------------------------------------------------------------ offline

/**
 * Hook from Sim.catchUp (each coarse step): any live boss is dropped, and every boss that would have woken since
 * is fought by the strongest online adventurers over its stay. If their damage is enough, they share the kill with
 * the same reward rules as a live kill (rewardAgentKill keeps the ledger consistent). No player loot.
 */
export function worldBossCoarse(g: Game) {
  const rt = wbRuntime(g);
  if (rt.boss) {
    rt.boss.dead = true;
    clearBoss(g);
  }
  const w = ensureWorldBoss(g.s);
  const cur = Math.floor(g.now / WB_SLOT);
  // a corrupt or ancient cursor must not turn one step into thousands of coarse fights
  if (w.done < cur - COARSE_MAX_SLOTS) w.done = cur - COARSE_MAX_SLOTS;
  for (let slot = w.done + 1; slot <= cur; slot++) {
    if (slotStart(g.s.seed, slot) > g.now) break;
    w.done = slot;
    coarseFight(g, slotDef(slot));
  }
}

/** Most missed bosses resolved in one catch-up step (~3.5 days of world time). */
const COARSE_MAX_SLOTS = 100;

function coarseFight(g: Game, def: WorldBossDef) {
  const sim = g.sim;
  const level = bossLevel(def);
  const fighters = sim
    .online()
    .filter((a) => sim.combatLevel(a) >= minJoinLevel(def) && sim.r.chance(JOIN[a.personality] ?? 0.2))
    .map((a) => {
      const dps = agentDps(g, a);
      return { a, dps, eff: dps * sim.r.range(0.4, 1) };
    })
    .sort((x, y) => y.eff - x.eff);
  // same pool as a live spawn: sized to everyone able to answer, fought by those who did
  const hp = wbMaxHp(level, crowdDps(g, def));
  const total = fighters.reduce((s, f) => s + f.eff, 0);
  if (!fighters.length || total * WB_STAY * sim.r.range(0.3, 0.7) < hp) return;
  const k: BossKillInfo = { def, level, xp: bossXp(level), gold: bossGold(level) };
  const min = contributorMin(hp, level);
  const counted = fighters.filter((f) => (f.eff / total) * hp >= min);
  counted.forEach((f, i) => rewardAgent(g, f.a, k, f.eff / total, i < 3));
  recordKill(g, def, counted.slice(0, 3).map((f) => f.a.name), counted.length, true);
}
