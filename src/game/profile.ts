import { agentAttunePicks, agentGatherPicks, attuneNode } from './attune';
import type { RNG } from '../core/rng';
import { BASE, MAT, SLOTS, SLOT_NAMES, type Item, type Slot } from '../data/items';
import { ZONES } from '../data/monsters';
import { PERSONALITIES } from '../data/names';
import { RECIPES } from '../data/recipes';
import { SKILLS, levelForXp, type SkillId } from '../data/skills';
import { WHISPER_GOSSIP, WHISPER_JUST_DIED, WHISPER_PERSONA, WHISPER_RECENT_DEED, WHISPER_STATE, WHISPER_TOPIC } from '../data/whispers';
import type { Game } from './game';
import type { AgentState } from './state';
import { affinity, goalProgress, opinionLabel } from './bonds';
import { callingHistory } from './merchants';
import { agentStandingText, agentTitle } from './contracts';
import { travelPurpose } from './travel';
import { PLACE_REF } from './places';
import { outpostDoing } from './outpost';
import { haulDoing } from './haulers';
import { homeDoing } from './homestead';
import { croftWalkDoing } from './croftguests';
import { caravanDoing } from './caravans';
import { PLACE_VISIT } from '../data/places';
import { ruinWalkText } from './ruinwalks';
import { roadCampDoing } from './roadcamps';
import { refOf } from './actor';

/** "5m ago" style relative time (world seconds). */
export function fmtAgo(sec: number): string {
  sec = Math.max(0, sec);
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

/** A deliberately vague wealth label: nobody shows their exact purse. */
export function wealthBracket(gold: number): string {
  if (gold < 150) return 'Scraping by';
  if (gold < 1200) return 'Modest';
  if (gold < 6000) return 'Comfortable';
  if (gold < 25000) return 'Well-off';
  if (gold < 100000) return 'Wealthy';
  return 'Absurdly rich';
}

const ROLE: Record<string, string> = Object.fromEntries(PERSONALITIES.map((p) => [p.id, p.label]));

function recipeLabel(id: string | number | undefined): string {
  const r = RECIPES.find((x) => x.id === id);
  if (!r) return '';
  if (r.outMat) return MAT[r.outMat.id]?.name ?? '';
  // a talisman goes by its pattern's name (Trophy Lodge), a leather piece or a pack likewise (Tannery)
  if (r.station === 'lodge' || r.station === 'tannery') return r.name;
  if (r.outGear) return BASE[r.outGear.base]?.name ?? '';
  return '';
}

export function activityText(g: Game, a: AgentState): string {
  if (!a.online) return 'Offline';
  const walk = ruinWalkText(g, a);
  if (walk) return walk;
  const road = roadCampDoing(g, a);
  if (road) return road;
  const trip = travelPurpose(g, a.id);
  if (trip) return trip;
  const guard = caravanDoing(g, a);
  if (guard) return guard;
  const haul = haulDoing(g, a);
  if (haul) return haul;
  const stockade = outpostDoing(g, a);
  if (stockade) return stockade;
  const lane = croftWalkDoing(g, a);
  if (lane) return lane;
  const visit = homeDoing(g, a);
  if (visit) return visit;
  if (a.task.ref === PLACE_REF) {
    const p = (g.world.places ?? []).find((s) => s.x === a.task.tx && s.y === a.task.ty);
    if (p && PLACE_VISIT[p.id]) return PLACE_VISIT[p.id];
  }
  const zone = ZONES[g.world.zoneAt(a.x, a.y)]?.name ?? 'the wilds';
  switch (a.task.kind) {
    case 'gather':
      return `Gathering in ${zone}`;
    case 'fight':
      return `Hunting in ${zone}`;
    case 'craft': {
      const what = recipeLabel(a.task.ref);
      return what ? `Crafting ${what}` : 'Crafting in town';
    }
    case 'trade':
      return 'Trading at the post';
    case 'rift':
      return 'Fighting at the Rift';
    case 'return':
      return 'Travelling back to town';
    default:
      return `Idling in ${zone}`;
  }
}

export interface AgentProfile {
  id: string;
  name: string;
  role: string;
  online: boolean;
  combat: number;
  total: number;
  skills: { id: SkillId; name: string; icon: string; lvl: number }[];
  gear: { slot: Slot; slotName: string; item: Item | null }[];
  wealth: string;
  activity: string;
  kills: number;
  deaths: number;
  deeds: { ago: string; text: string }[];
  friends: { id: string; name: string }[];
  rivals: { id: string; name: string }[];
  /** What they think of the player. */
  opinion: { label: string; value: number };
  goal: { text: string; pct: number } | null;
  /** Attunements they follow (combat for their weapon, then gathering). */
  attune: { id: string; icon: string; name: string; desc: string }[];
  /** "Once a miner, now a trader" if they changed calling. */
  calling: string | null;
  /** Best standings with the town patrons ("Trusted with Cooper Haldric"), from contracts they filled. */
  standing: string | null;
  /** Title bestowed by a patron who holds them Honoured (Contracts 4.0), or null. */
  title: string | null;
  /** Gold owed to a friend, and friends who owe them (ties.ts). */
  owes: { id: string; name: string; gold: number } | null;
  owedBy: { id: string; name: string; gold: number }[];
  /** Recent challenges, newest first. */
  duels: { ago: string; text: string; res: number }[];
  /** A contest with the player: offered (answer it) or running (live score). */
  challenge: { offered: boolean; wager: number; you?: number; them?: number; left?: number } | null;
}

/** Everything the profile panel shows, computed from real agent state. */
export function agentProfile(g: Game, a: AgentState): AgentProfile {
  // (Kilncraft once they have some, as `totalLevel` counts it)
  const skills = SKILLS.filter((s) => s.id !== 'kilncraft' || a.xp.kilncraft > 0).map((s) => ({ id: s.id, name: s.name, icon: s.icon, lvl: levelForXp(a.xp[s.id] ?? 0) }));
  return {
    id: a.id,
    name: a.name,
    role: ROLE[a.personality] ?? a.personality,
    online: a.online,
    combat: levelForXp(a.xp.combat ?? 0),
    total: skills.reduce((s, x) => s + x.lvl, 0),
    skills,
    gear: SLOTS.map((slot) => ({ slot, slotName: SLOT_NAMES[slot], item: a.gear[slot] ?? null })),
    wealth: wealthBracket(a.gold),
    activity: activityText(g, a),
    kills: a.kills,
    deaths: a.deaths,
    deeds: [...(a.deeds ?? [])].reverse().map((d) => ({ ago: fmtAgo(g.now - d.t), text: d.text })),
    friends: g.sim.bonds.friendsOf(a).slice(0, 4).map((x) => ({ id: x.id, name: x.name })),
    rivals: g.sim.bonds.grudgesOf(a).slice(0, 3).map((x) => ({ id: x.id, name: x.name })),
    opinion: { label: opinionLabel(affinity(a, refOf(g))), value: Math.round(affinity(a, refOf(g))) },
    calling: callingHistory(a),
    standing: agentStandingText(a),
    title: agentTitle(a),
    owes: owesOf(g, a),
    owedBy: g.sim.ties.debtorsOf(a).map((x) => ({ id: x.a.id, name: x.a.name, gold: Math.ceil(x.gold) })),
    duels: [...(a.duels ?? [])].reverse().map((d) => ({ ago: fmtAgo(g.now - d.t), res: d.res, text: duelText(d) })),
    challenge: challengeOf(g, a),
    attune: [...agentAttunePicks(a, BASE[a.gear.weapon?.base ?? 'sword']?.weapon ?? 'sword'), ...agentGatherPicks(a, 'hew'), ...agentGatherPicks(a, 'wild')]
      .map((id) => attuneNode(id))
      .filter((n): n is NonNullable<typeof n> => !!n)
      .map((n) => ({ id: n.id, icon: n.icon, name: n.name, desc: n.desc })),
    goal: a.goal ? { text: `Saving for ${a.goal.label}`, pct: Math.round(goalProgress(a) * 100) } : null,
  };
}

const DUEL_KIND: Record<string, string> = { spar: 'sparring bout', race: 'gathering race', hunt: 'hunting contest' };
function duelText(d: { name: string; kind: string; res: number; wager: number }): string {
  const what = DUEL_KIND[d.kind] ?? 'challenge';
  const w = d.wager > 0 ? ` (${d.res > 0 ? '+' : '−'}${d.wager}g)` : '';
  return d.res > 0 ? `Won a ${what} vs ${d.name}${w}` : d.res < 0 ? `Lost a ${what} to ${d.name}${w}` : `Drew a ${what} with ${d.name}`;
}

function owesOf(g: Game, a: AgentState): AgentProfile['owes'] {
  const d = a.debt;
  const l = d && g.sim.byId(d.to);
  return d && l ? { id: l.id, name: l.name, gold: Math.ceil(d.gold) } : null;
}

function challengeOf(g: Game, a: AgentState): AgentProfile['challenge'] {
  const c = g.sim.ties.challenge;
  if (!c || c.from !== a.id) return null;
  const sc = g.sim.ties.contestScore();
  return sc ? { offered: false, wager: c.wager, you: sc.p, them: sc.a, left: sc.left } : { offered: true, wager: c.wager };
}

function bestSkill(a: AgentState): { name: string; lvl: number } {
  let best = { name: 'Combat', lvl: 0 };
  for (const s of SKILLS) {
    const l = levelForXp(a.xp[s.id] ?? 0);
    if (l > best.lvl) best = { name: s.name.toLowerCase(), lvl: l };
  }
  return best;
}

function fill(t: string, g: Game, a: AgentState): string {
  const bs = bestSkill(a);
  const mats = Object.entries(a.bag).filter(([id, q]) => q > 0 && MAT[id]);
  const mat = mats.length ? MAT[mats.sort((x, y) => y[1] - x[1])[0][0]].name : 'stuff';
  const last = a.deeds?.[a.deeds.length - 1];
  const vars: Record<string, string> = {
    p: g.p.name,
    zone: ZONES[g.world.zoneAt(a.x, a.y)]?.name ?? 'town',
    skill: bs.name,
    lvl: String(bs.lvl),
    mat,
    task: activityText(g, a).toLowerCase(),
    deed: last ? last.text.charAt(0).toLowerCase() + last.text.slice(1) : '',
  };
  return t.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
}

/** A canned but contextual reply to a player whisper (no network, no LLM). */
export function whisperReply(g: Game, a: AgentState, text: string, r: RNG): string {
  const t = text.toLowerCase();
  const last = a.deeds?.[a.deeds.length - 1];
  const recent = last && g.now - last.t < 300;
  let pool: string[];
  if (/\b(noob|idiot|stupid|trash|loser)\b/.test(t)) pool = WHISPER_TOPIC.rude;
  else if (/\b(thx|thanks|thank|ty)\b/.test(t)) pool = WHISPER_TOPIC.thanks;
  else if (/\b(buy|sell|price|wts|wtb|trade|gold|cost)\b/.test(t)) pool = WHISPER_TOPIC.trade;
  else if (/\b(help|tip|tips|how|where|advice)\b/.test(t) || t.includes('?')) pool = WHISPER_TOPIC.help;
  else if (/\b(group|party|join|duo|team|together)\b/.test(t)) pool = WHISPER_TOPIC.group;
  else if (/\b(hi|hey|hello|yo|sup|o\/|bonjour|salut)\b/.test(t)) pool = WHISPER_TOPIC.hi;
  else if (recent && /^Was slain/.test(last!.text)) pool = WHISPER_JUST_DIED;
  else if (recent) pool = WHISPER_RECENT_DEED;
  else pool = r.chance(0.35) ? WHISPER_PERSONA[a.personality] : WHISPER_STATE[a.task.kind] ?? WHISPER_STATE.idle;
  if (!pool.length) pool = WHISPER_STATE.idle;
  return fill(r.pick(pool), g, a);
}

/** A public line about the player; only used after the player really whispered this agent. */
export function whisperGossip(g: Game, a: AgentState, r: RNG): string {
  return fill(r.pick(WHISPER_GOSSIP), g, a);
}

/**
 * On a realm: is this a click on a station's house or its door tile? It is the station's then, whoever stands there
 * (benches are busy places): an adventurer beside the door, or one who steps off it, is clicked as ever.
 */
function onDoor(g: Game, wx: number, wy: number): boolean {
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  for (const s of g.world.stations) if (tx >= s.bx && tx < s.bx + s.w && ty >= s.by && (ty < s.by + s.h || (tx === s.x && ty === s.y))) return s.id !== 'homestead' || !g.world.walkable(tx, ty);
  return false;
}

/** The online adventurer under a world-space click, unless a monster is the more obvious target. */
export function pickAgent(g: Game, wx: number, wy: number): AgentState | null {
  if (g.chunked && onDoor(g, wx, wy)) return null;
  for (const m of g.monsters) if (!m.dead && Math.hypot(m.x - wx, m.y - 0.3 * m.size - wy) / m.size < 0.6) return null;
  let best: AgentState | null = null;
  let bd = 0.55;
  for (const a of g.s.agents) {
    if (!a.online) continue;
    const d = Math.hypot(a.x - wx, a.y - 0.4 - wy);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}
