import type { RNG } from '../core/rng';
import { levelForXp, MAX_LEVEL, SKILL_BY_ID, xpToNext, type SkillId } from '../data/skills';
import { GUILD_ADJ, GUILD_COLORS, GUILD_GROUP, GUILD_LINES, GUILD_NOUN, GUILD_PLACE, GUILD_QUEST_TEXT } from '../data/guilds';
import { ZONES } from '../data/monsters';
import { CLOSED_TALK } from '../data/realmclosed';
import { actorOf, charOf, isMe, isPlayerRef, refOf } from './actor';
import { Charters, type GuildCharter } from './charters';
import { Feuds, type FeudResult, type GuildFeud, type GuildTruce } from './feuds';
import type { Game } from './game';
import type { Sim } from './sim';
import { socialOf } from './socialview';
import { totalLevel, type AgentState, type GameState } from './state';

/**
 * Guilds: persistent adventurer organisations (saved in GameState.guilds).
 * Agents found and join them over time by affinity; members pay small dues into the guild bank
 * (a transfer between holders: never a faucet/sink); the bank sends grants back to members.
 * Only a dissolving guild's leftover bank or the player's founding fee leave the realm (ledger `guild`).
 */

export type GuildEthos = 'warband' | 'artisans' | 'traders' | 'wayfarers';

export interface Guild {
  id: string;
  name: string;
  tag: string;
  color: string;
  ethos: GuildEthos;
  founded: number;
  founder: string;
  /** Agent id or 'player'. */
  leader: string;
  /** Agent ids, plus 'player' when the player is a member. */
  members: string[];
  bank: number;
  /** Notable member deeds since founding (levels, rare loot, elites). */
  renown: number;
  /** Guild hall upgrade levels (optional: older saves have none). */
  hall?: Partial<Record<HallLine, number>>;
  /** Weekly contests won (prestige). */
  laurels?: number;
  /** Guild quests completed (optional). */
  questsDone?: number;
  /** World bosses where this guild dealt the most damage (optional). */
  crowns?: number;
  /** Guild feuds won (optional; feuds.ts). */
  feudsWon?: number;
  /** Guild charters sealed, and charter races won (optional; charters.ts). */
  charters?: number;
  chartersWon?: number;
}

/**
 * A shared guild quest: every member's real deeds count (a gathering/crafting action in `skill`, or a kill in `zone`).
 * Completing it pays a purse (a faucet, ledger `guildquest`) split by contribution, plus a cut for the bank.
 */
export interface GuildQuest {
  kind: 'skill' | 'slay' | 'craft';
  skill?: SkillId;
  zone?: number;
  need: number;
  have: number;
  posted: number;
  ends: number;
  /** Contributions per member ref (agent id or 'player'). */
  by: Record<string, number>;
  state: 'open' | 'done' | 'lapsed';
  /** World time when the next quest goes up (set once this one is over). */
  next?: number;
  half?: boolean;
}

/** Contest points per guild: [hunt, harvest, craft]. */
export type ContestPts = [number, number, number];
export interface GuildContest {
  /** World-time week index (floor(time / CONTEST_WEEK)). */
  week: number;
  pts: Record<string, ContestPts>;
}
export interface ContestChampion {
  week: number;
  t: number;
  tag: string;
  name: string;
  color: string;
  pts: number;
}

export interface GuildsSave {
  list: Guild[];
  nextId: number;
  /** Weekly guild contest (optional: filled lazily). */
  contest?: GuildContest;
  /** Recent contest winners, newest last (capped). */
  champions?: ContestChampion[];
  /** Current guild quest per guild id (optional: filled lazily). */
  quests?: Record<string, GuildQuest>;
  /** The running guild feud (optional; feuds.ts). */
  feud?: GuildFeud;
  /** Recent feud outcomes, newest last (capped). */
  feuds?: FeudResult[];
  /** World time before which no new feud breaks out. */
  feudNext?: number;
  /** Bonds 4.0: guild pairs under a truce (optional; feuds.ts). */
  truces?: GuildTruce[];
  /** Guilds 4.0: the player's guild's charter (optional; charters.ts). */
  charter?: GuildCharter;
}

/** How long a guild quest stays open (world seconds). */
export const QUEST_TIME = 3 * 3600;
/** Pause between two quests of a guild. */
const QUEST_GAP: [number, number] = [900, 2400];
/** Share of a completed quest's purse that goes to the guild bank. */
export const QUEST_BANK_CUT = 0.25;
/** Expected quest progress per online agent member per second (calibrated on live sims; used offline too). */
const QUEST_RATE = { skill: 0.0035, slay: 0.0045, craft: 0.002 };
/** Node-gathering skills members go out of their way for (agents favour the guild's quest skill). */
const QUEST_SKILLS: SkillId[] = (['logging', 'mining', 'fishing', 'herbalism'] as SkillId[]).filter((s) => SKILL_BY_ID[s]);

export function questText(q: GuildQuest): string {
  if (q.kind === 'slay') return `Slay ${q.need} monsters in ${ZONES[q.zone ?? 1]?.name ?? 'the wilds'}`;
  if (q.kind === 'craft') return `Craft ${q.need} goods at the town's stations`;
  return (GUILD_QUEST_TEXT[q.skill ?? ''] ?? `Earn ${'{n}'} ${SKILL_BY_ID[q.skill as SkillId]?.name ?? 'skill'} deeds`).replace('{n}', String(q.need));
}
/** Gold a completed quest pays out in total (members + bank). */
export const questPurse = (q: GuildQuest) => Math.round(50 + q.need * (q.kind === 'slay' ? 1 + (q.zone ?? 1) * 0.5 : q.kind === 'craft' ? 3 : 1.5));

/** Shorten a (possibly long, agent-made) guild name for tight UI spots. */
export function shortGuildName(name: string, max = 24): string {
  return name.length <= max ? name : name.slice(0, max - 1).trimEnd() + '…';
}

// ------------------------------------------------------------------ guild hall
export type HallLine = 'ring' | 'loft' | 'bench' | 'coffer';
export interface HallDef {
  id: HallLine;
  name: string;
  /** Perk per level, in percent. */
  per: number;
  perk: string;
  /** Gold from the guild bank for levels 1..3 (destroyed: ledger `guildhall`). */
  costs: number[];
}
export const HALL: HallDef[] = [
  { id: 'ring', name: 'Sparring Ring', per: 3, perk: '+{v}% Combat XP', costs: [400, 1100, 2600] },
  { id: 'loft', name: 'Lantern Loft', per: 3, perk: '+{v}% gathering & crafting XP', costs: [400, 1100, 2600] },
  { id: 'bench', name: 'Mending Bench', per: 6, perk: 'Repairs cost {v}% less', costs: [350, 950, 2200] },
  { id: 'coffer', name: 'Counting Room', per: 3, perk: '+{v}% gold from monsters', costs: [450, 1250, 2900] },
];
export const HALL_BY_ID = Object.fromEntries(HALL.map((h) => [h.id, h])) as Record<HallLine, HallDef>;
export const HALL_MAX = 3;
export const hallPerkText = (h: HallDef, lvl: number) => h.perk.replace('{v}', String(h.per * lvl));
const ETHOS_HALL: Record<GuildEthos, HallLine> = { warband: 'ring', artisans: 'loft', traders: 'coffer', wayfarers: 'bench' };

/** One world-time week. */
export const CONTEST_WEEK = 7 * 86400;
/** Contest points for a full level's worth of (unboosted) XP: deeds count relative to the doer's level. */
export const CONTEST_PER_LEVEL = 10;
/** Perf 3f: xpToNext of each whole level 0..MAX_LEVEL (every xp gain of a guild member scores contest points). */
const XP_TO_NEXT = Array.from({ length: MAX_LEVEL + 1 }, (_, l) => xpToNext(l));
/** Contest points for `amount` XP earned at `level`. */
export const contestPoints = (amount: number, level: number) => {
  const l = Math.max(1, level);
  // whole levels in the table (levelForXp's are), anything else worked out
  return (amount * CONTEST_PER_LEVEL) / Math.max(1, Number.isInteger(l) && l <= MAX_LEVEL ? XP_TO_NEXT[l] : xpToNext(l));
};

export const newGuilds = (): GuildsSave => ({ list: [], nextId: 1 });

export const GUILD_CHAT_COLOR = '#9fe07a';
/** Gold the player pays to register a new guild (a sink). */
export const PLAYER_FOUND_FEE = 750;
/** Total level the player needs before guilds come recruiting. */
export const INVITE_TOTAL_LEVEL = 80;
export const GUILD_CAP = 16;
const MIN_GUILDS = 4;
const MAX_GUILDS = 8;
/** Agents seed their new guild's bank with this (transfer). */
const FOUND_STAKE = 200;
const FOUND_TOTAL_LEVEL = 170;
const TICK = 20;

const ETHOS_OF: Record<string, GuildEthos> = { grinder: 'warband', hunter: 'warband', gatherer: 'artisans', crafter: 'artisans', merchant: 'traders', casual: 'wayfarers' };

/** Strip a typed guild name to safe characters. Returns '' when unusable. */
export function sanitizeGuildName(raw: string): string {
  const s = String(raw ?? '')
    .replace(/[^A-Za-z0-9 '\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();
  return s.replace(/[^A-Za-z]/g, '').length >= 3 ? s : '';
}

/** Stable per-agent quirk: some adventurers never join a guild. */
function loner(a: AgentState): boolean {
  let h = 0;
  for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) >>> 0;
  return h % 10 < 3;
}

export function guildBankTotal(s: GameState): number {
  let t = 0;
  for (const gd of s.guilds?.list ?? []) t += Number.isFinite(gd.bank) ? gd.bank : 0;
  // gold staked on a running feud is still in the realm (escrow between two banks)
  const st = s.guilds?.feud?.stake;
  if (typeof st === 'number' && Number.isFinite(st) && st > 0) t += st * 2;
  return t;
}

export class Guilds {
  /** Pending invite to the player (runtime only). */
  invite: { guild: Guild; expires: number } | null = null;
  private acc = 0;
  private inviteTimer = 300;
  private declined = new Set<string>();
  private byMember = new Map<string, Guild>();
  private tagByName = new Map<string, Guild>();
  private lastChat = new Map<string, number>();
  /** Bonds 3.0: feuds between guilds whose members hold grudges (feuds.ts). */
  feuds: Feuds;
  /** Guilds 4.0: quest chains for the player's guild, raced by a rival (charters.ts). */
  charters: Charters;

  constructor(
    private g: Game,
    private sim: Sim,
    private r: RNG,
  ) {
    this.feuds = new Feuds(g, sim, this, () => this.r);
    this.charters = new Charters(g, sim, this);
  }

  get S(): GuildsSave {
    return (this.g.s.guilds ??= newGuilds());
  }
  get list(): Guild[] {
    return this.S.list;
  }
  guildOf(ref: string): Guild | null {
    if (!this.byMember.size && this.list.length) this.reindex();
    return this.byMember.get(ref) ?? null;
  }
  get playerGuild(): Guild | null {
    return this.list.find((gd) => gd.members.includes(refOf(this.g))) ?? null;
  }
  /** Tag for a chat speaker name. Adventurers win a name clash: a player sharing an adventurer's name must not
   *  lend that adventurer the player's guild tag (UI passes ids where it has them). */
  tagForName(name: string): Guild | null {
    if (!this.tagByName.size && this.list.length) this.reindex();
    return this.tagByName.get(name) ?? null;
  }
  nameOf(ref: string) {
    // (R2-live: any player in the game, whoever acts; the adventurers' beat runs as nobody)
    const pa = isPlayerRef(ref) ? actorOf(this.g, ref) : undefined;
    if (pa) return charOf(this.g, pa).name;
    const a = this.sim.byId(ref);
    if (a) return a.name;
    // the realm client has no adventurers: the server's mirror names them (S2.4)
    const names = socialOf(this.g)?.names;
    if (names && Object.prototype.hasOwnProperty.call(names, ref)) return names[ref];
    // a player who is away: the guild they lead is one they founded
    return this.list.find((gd) => gd.leader === ref && isPlayerRef(ref))?.founder ?? '?';
  }
  /** Do `fn` as each player in the game who is of this guild (solo: the player, when a member). */
  told(gd: Guild, fn: () => void) {
    if (this.sim.isQuiet) return;
    for (const pa of this.g.roster) if (gd.members.includes(pa.ref)) this.g.withActor(pa, fn);
  }
  totalLevels(gd: Guild): number {
    const lv = socialOf(this.g)?.levels;
    if (lv && Object.prototype.hasOwnProperty.call(lv, gd.id)) return lv[gd.id];
    let t = 0;
    for (const m of gd.members) {
      const pa = isPlayerRef(m) ? actorOf(this.g, m) : undefined;
      if (pa) t += totalLevel(charOf(this.g, pa).xp);
      else {
        const a = this.sim.byId(m);
        if (a) t += totalLevel(a.xp);
      }
    }
    return t;
  }

  // ------------------------------------------------------------------ hall perks
  hallLevel(gd: Guild | null, line: HallLine): number {
    const v = gd?.hall?.[line] ?? 0;
    return Number.isFinite(v) ? Math.max(0, Math.min(HALL_MAX, Math.floor(v))) : 0;
  }
  /** Perk value (percent) a member of `ref`'s guild enjoys from one hall line. */
  perk(ref: string, line: HallLine): number {
    return this.hallLevel(this.guildOf(ref), line) * HALL_BY_ID[line].per;
  }
  /**
   * Hook for every XP gain (player and agents): scores contest points for the member's guild
   * and returns the hall's XP multiplier.
   */
  xpBoost(ref: string, skill: SkillId, amount: number): number {
    const gd = this.guildOf(ref);
    if (!gd || !(amount > 0)) return 1;
    const kind = SKILL_BY_ID[skill]?.kind ?? 'crafting';
    const p = this.contestPts(gd);
    const pa = isPlayerRef(ref) ? actorOf(this.g, ref) : undefined;
    const xp = (pa ? charOf(this.g, pa) : this.sim.byId(ref))?.xp[skill];
    const pts = contestPoints(amount, levelForXp(Number.isFinite(xp) ? (xp as number) : 0));
    const k = kind === 'combat' ? 0 : kind === 'gathering' ? 1 : 2;
    if (Number.isFinite(pts)) {
      p[k] += pts;
      this.feuds.credit(gd, k, pts);
    }
    if (!this.sim.isQuiet) {
      this.questCredit(gd, ref, skill);
      this.charters.credit(gd, ref, skill);
    }
    return this.xpMul(ref, skill);
  }
  /** The hall's XP multiplier alone, for a member of `ref`'s guild. */
  xpMul(ref: string, skill: SkillId): number {
    return 1 + this.perk(ref, SKILL_BY_ID[skill]?.kind === 'combat' ? 'ring' : 'loft') / 100;
  }
  repairMult(ref: string): number {
    return 1 - this.perk(ref, 'bench') / 100;
  }
  goldMult(ref: string): number {
    return 1 + this.perk(ref, 'coffer') / 100;
  }
  /** Gold for the next level of a hall line, or null when maxed. */
  nextCost(gd: Guild, line: HallLine): number | null {
    const l = this.hallLevel(gd, line);
    return l >= HALL_MAX ? null : HALL_BY_ID[line].costs[l];
  }
  /** Cheapest affordable-someday upgrade, ethos line first on ties. */
  private wantedUpgrade(gd: Guild): { line: HallLine; cost: number } | null {
    let best: { line: HallLine; cost: number } | null = null;
    const fav = ETHOS_HALL[gd.ethos];
    for (const h of HALL) {
      const c = this.nextCost(gd, h.id);
      if (c == null) continue;
      const eff = h.id === fav ? c * 0.6 : c;
      if (!best || eff < (best.line === fav ? best.cost * 0.6 : best.cost)) best = { line: h.id, cost: c };
    }
    return best;
  }
  /** Spend the bank on a hall level. The gold leaves the realm (ledger `guildhall`). */
  buildHall(gd: Guild, line: HallLine): boolean {
    const cost = this.nextCost(gd, line);
    if (cost == null || !(gd.bank >= cost)) return false;
    gd.bank -= cost;
    this.g.ledger('out', 'guildhall', cost);
    const lvl = this.hallLevel(gd, line) + 1;
    (gd.hall ??= {})[line] = lvl;
    const h = HALL_BY_ID[line];
    const by = this.nameOf(gd.leader);
    if (!isPlayerRef(gd.leader)) {
      const a = this.sim.byId(gd.leader);
      if (a) this.sim.recordDeed(a, `Raised the ${h.name} of <${gd.tag}> to level ${lvl}.`);
    }
    if (!this.sim.isQuiet) this.g.say('', `<${gd.tag}> ${gd.name} raised its ${h.name} to level ${lvl} (${hallPerkText(h, lvl)} for members).`, 'event', gd.color);
    const lead = this.sim.byId(gd.leader);
    this.say(gd, lead?.online ? lead : this.mate(gd), GUILD_LINES.hall, { hall: h.name, lvl, perk: hallPerkText(h, lvl).toLowerCase(), name: by });
    this.g.emit('guild');
    return true;
  }
  /** Player-led guild: the leader spends the bank. Returns an error, or null. */
  playerBuild(line: HallLine): string | null {
    const gd = this.playerGuild;
    if (!gd) return 'You are not in a guild.';
    if (!isMe(this.g, gd.leader)) return 'Only the guild leader can order hall upgrades.';
    const cost = this.nextCost(gd, line);
    if (cost == null) return 'That part of the hall is fully built.';
    if (!(gd.bank >= cost)) return `The guild bank needs ${cost}g.`;
    return this.buildHall(gd, line) ? null : `The guild bank needs ${cost}g.`;
  }
  /** Player chips in to the guild bank (a transfer: no ledger entry). */
  donate(amount: number): boolean {
    const gd = this.playerGuild;
    amount = Math.floor(amount);
    if (!gd || !(amount > 0) || this.g.p.gold < amount) return false;
    this.g.p.gold -= amount;
    gd.bank += amount;
    this.say(gd, this.mate(gd), GUILD_LINES.donate, { name: this.g.p.name, gold: amount }, true);
    this.g.emit('gold');
    this.g.emit('guild');
    return true;
  }

  // ------------------------------------------------------------------ weekly contest
  get contest(): GuildContest {
    const S = this.S;
    const wk = Math.floor(this.g.s.time / CONTEST_WEEK);
    if (!S.contest || typeof S.contest !== 'object' || !Number.isFinite(S.contest.week) || S.contest.week > wk || !S.contest.pts || typeof S.contest.pts !== 'object') S.contest = { week: wk, pts: {} };
    return S.contest;
  }
  private contestPts(gd: Guild): ContestPts {
    const c = this.contest;
    let p = c.pts[gd.id];
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) p = c.pts[gd.id] = [0, 0, 0];
    return p;
  }
  /** Current standings (best first). */
  standings(): { gd: Guild; pts: ContestPts; total: number }[] {
    const c = this.contest;
    return this.list
      .map((gd) => {
        const p = c.pts[gd.id];
        const pts: ContestPts = Array.isArray(p) && p.length === 3 ? [p[0] || 0, p[1] || 0, p[2] || 0] : [0, 0, 0];
        return { gd, pts, total: pts[0] + pts[1] + pts[2] };
      })
      .sort((a, b) => b.total - a.total);
  }
  /** Seconds of world time left in the current contest week. */
  get contestLeft(): number {
    return (this.contest.week + 1) * CONTEST_WEEK - this.g.s.time;
  }
  /** Close the week when world time has moved past it: crown the winner, start fresh. */
  private contestRollover() {
    const wk = Math.floor(this.g.s.time / CONTEST_WEEK);
    const c = this.contest;
    if (wk <= c.week) return;
    const top = this.standings()[0];
    if (top && top.total >= 1) {
      const gd = top.gd;
      gd.laurels = (gd.laurels ?? 0) + 1;
      const champ: ContestChampion = { week: c.week, t: Math.round(this.g.s.time), tag: gd.tag, name: gd.name, color: gd.color, pts: Math.round(top.total) };
      const list = (this.S.champions = Array.isArray(this.S.champions) ? this.S.champions : []);
      list.push(champ);
      if (list.length > 8) list.splice(0, list.length - 8);
      const runner = this.standings()[1];
      if (!this.sim.isQuiet)
        this.g.say('', `🏆 Weekly Guild Contest: <${gd.tag}> ${gd.name} wins with ${champ.pts.toLocaleString()} points${runner && runner.total >= 1 ? `, ahead of <${runner.gd.tag}> (${Math.round(runner.total).toLocaleString()})` : ''}. Laurels: ${gd.laurels}.`, 'event', gd.color);
      const pg = this.playerGuild;
      if (pg) this.say(pg, this.mate(pg), pg === gd ? GUILD_LINES.contestWin : GUILD_LINES.contestLose, { winner: `<${gd.tag}>` });
    }
    this.S.contest = { week: wk, pts: {} };
    this.g.emit('guild');
  }

  /** The member and tag indexes rebuilt (S2.4: the realm client calls it when the server's guilds arrive). */
  reindex() {
    this.byMember.clear();
    this.tagByName.clear();
    for (const gd of this.list)
      for (const m of gd.members) {
        this.byMember.set(m, gd);
        if (!isPlayerRef(m)) this.tagByName.set(this.nameOf(m), gd);
      }
    // the player's name only maps to their guild when no adventurer goes by the same name
    const pg = this.byMember.get(refOf(this.g));
    if (pg && !this.tagByName.has(this.g.p.name)) this.tagByName.set(this.g.p.name, pg);
  }

  private fill(t: string, vars: Record<string, string | number>) {
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    return t;
  }

  /** [Guild] channel: only heard by the players who are members. */
  private say(gd: Guild, from: AgentState | null, lines: string[], vars: Record<string, string | number> = {}, minor = false) {
    if (!from || this.sim.isQuiet || !this.g.roster.some((pa) => gd.members.includes(pa.ref))) return;
    const now = this.g.now;
    if (minor && now - (this.lastChat.get(gd.id) ?? -999) < 15) return;
    this.lastChat.set(gd.id, now);
    const text = this.fill((this.r.pick(lines), this.sim.chatter.own(lines)), { tag: gd.tag, guild: gd.name, ...vars });
    this.told(gd, () => this.g.say(from.name, text, 'guild', gd.color));
  }
  /** A random online agent member other than `not`. */
  private mate(gd: Guild, not?: string): AgentState | null {
    const on = gd.members.filter((m) => m !== not && !isPlayerRef(m)).map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
    return on.length ? this.r.pick(on) : null;
  }

  // ------------------------------------------------------------------ guild quests
  get quests(): Record<string, GuildQuest> {
    const S = this.S;
    if (!S.quests || typeof S.quests !== 'object' || Array.isArray(S.quests)) S.quests = {};
    return S.quests;
  }
  /** The guild's quest (open, or the last one while the next is pending), repaired if damaged. */
  questOf(gd: Guild | null): GuildQuest | null {
    if (!gd) return null;
    const q = this.quests[gd.id];
    if (!q || typeof q !== 'object') return null;
    if (!(Number.isFinite(q.need) && q.need > 0) || !Number.isFinite(q.have) || !Number.isFinite(q.ends) || (q.kind !== 'skill' && q.kind !== 'slay' && q.kind !== 'craft')) {
      delete this.quests[gd.id];
      return null;
    }
    if (!q.by || typeof q.by !== 'object' || Array.isArray(q.by)) q.by = {};
    // damaged contributions ('12' would concatenate, NaN would poison the split): drop them
    for (const k of Object.keys(q.by)) if (!(typeof q.by[k] === 'number' && Number.isFinite(q.by[k]) && q.by[k] > 0)) delete q.by[k];
    // progress stays within [0, need] (an open quest over the line completes on the next deed)
    q.have = Math.max(0, Math.min(q.have, q.need));
    return q;
  }

  /** Pick a quest that suits the guild: its ethos, and the skills and levels its members actually have. */
  makeQuest(gd: Guild): GuildQuest {
    const r = this.r;
    const ags = gd.members.map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a);
    const n = Math.max(2, ags.length + (gd.members.some(isPlayerRef) ? 1 : 0));
    const [slayW, craftW] = { warband: [0.6, 0.1], wayfarers: [0.35, 0.15], traders: [0.3, 0.25], artisans: [0.15, 0.35] }[gd.ethos] ?? [0.3, 0.2];
    const now = this.g.now;
    const base = { have: 0, posted: now, ends: now + QUEST_TIME, by: {}, state: 'open' as const };
    // sized for the members a guild can expect to have around, at their usual pace (with a little luck in it)
    const need = (rate: number) => Math.max(10, Math.min(400, Math.round((rate * QUEST_TIME * n * 0.4 * r.range(0.8, 1.2)) / 5) * 5));
    // R2-live: a slay quest names a zone of the solo map, so a chunked realm draws among the other kinds
    const roll = this.g.chunked ? slayW + r.next() * (1 - slayW) : r.next();
    if (roll < slayW) {
      // the zone where most members find monsters of their level
      const score = new Array(ZONES.length).fill(0);
      for (const a of ags) {
        const cl = this.sim.combatLevel(a);
        for (const sp of this.g.world.spawners) if (sp.level <= cl + 1 && sp.level >= cl - 8) score[this.g.world.zoneAt(sp.x, sp.y)] += 1;
      }
      let zone = 1;
      for (let z = 1; z < ZONES.length; z++) if (score[z] > score[zone]) zone = z;
      return { kind: 'slay', zone, need: need(QUEST_RATE.slay), ...base };
    }
    if (roll < slayW + craftW) return { kind: 'craft', need: need(QUEST_RATE.craft), ...base };
    // weight each gathering skill by how much the members have invested in it
    const skill = r.weighted(QUEST_SKILLS, (s) => 1 + ags.reduce((t, a) => t + levelForXp(a.xp[s] ?? 0), 0));
    return { kind: 'skill', skill, need: need(QUEST_RATE.skill), ...base };
  }

  /** The gathering skill a member's guild quest asks for (agents lean towards it), or null. */
  questSkill(ref: string): SkillId | null {
    const q = this.questOf(this.guildOf(ref));
    return q && q.state === 'open' && q.kind === 'skill' ? q.skill ?? null : null;
  }
  /** The zone a member's guild quest wants cleared, or null. */
  questZone(ref: string): number | null {
    const q = this.questOf(this.guildOf(ref));
    return q && q.state === 'open' && q.kind === 'slay' ? q.zone ?? null : null;
  }

  private postQuest(gd: Guild) {
    const q = (this.quests[gd.id] = this.makeQuest(gd));
    const lead = this.sim.byId(gd.leader);
    this.say(gd, lead?.online ? lead : this.mate(gd), GUILD_LINES.questPost, { quest: questText(q) });
    this.told(gd, () => this.g.system(`New guild quest for <${gd.tag}>: ${questText(q)}.`));
    this.g.emit('guild');
  }

  /** Post new quests, let overdue ones lapse. */
  private questTick() {
    const now = this.g.now;
    for (const gd of this.list) {
      const q = this.questOf(gd);
      if (!q) {
        // first quest: staggered so the guilds don't all post at once
        this.quests[gd.id] = { kind: 'skill', need: 1, have: 0, posted: now, ends: now, by: {}, state: 'lapsed', next: now + this.r.range(60, 900) };
        continue;
      }
      if (q.state === 'open' && now > q.ends) {
        q.state = 'lapsed';
        q.next = now + this.r.range(...QUEST_GAP);
        this.say(gd, this.mate(gd), GUILD_LINES.questLapse, { quest: questText(q), pct: Math.floor((q.have / q.need) * 100) });
        this.g.emit('guild');
      } else if (q.state !== 'open' && now >= (Number.isFinite(q.next) ? (q.next as number) : 0)) this.postQuest(gd);
    }
  }

  /** A member's real deed (one XP gain) moves the guild quest along. */
  private questCredit(gd: Guild, ref: string, skill: SkillId) {
    const q = this.questOf(gd);
    if (!q || q.state !== 'open' || this.g.now > q.ends) return;
    if (q.kind === 'skill') {
      if (skill !== q.skill) return;
    } else if (q.kind === 'craft') {
      if (SKILL_BY_ID[skill]?.kind !== 'crafting') return;
    } else {
      if (skill !== 'combat') return;
      let z: number;
      if (isMe(this.g, ref)) {
        if (this.g.delve) return;
        z = this.g.world.zoneAt(this.g.p.x, this.g.p.y);
      } else {
        const a = this.sim.byId(ref);
        if (!a) return;
        // agents live on the overworld, even while the player is down a delve
        z = (this.g.delve ? this.g.delve.over.world : this.g.world).zoneAt(a.x, a.y);
      }
      if (z !== q.zone) return;
    }
    this.questAdd(gd, q, ref, 1);
  }

  private questAdd(gd: Guild, q: GuildQuest, ref: string, n: number) {
    q.have += n;
    q.by[ref] = (q.by[ref] ?? 0) + n;
    if (isPlayerRef(ref) && isMe(this.g, ref)) this.g.emit('guild');
    if (q.have >= q.need) this.completeQuest(gd, q);
    else if (!q.half && q.have >= q.need / 2) {
      q.half = true;
      this.say(gd, this.mate(gd), GUILD_LINES.questHalf, { quest: questText(q) }, true);
    }
  }

  /** Offline: online members chip away at the quest at their usual pace. */
  private questCoarse(dt: number) {
    for (const gd of this.list) {
      const q = this.questOf(gd);
      if (!q || q.state !== 'open') continue;
      const on = gd.members.map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
      if (!on.length) continue;
      const rate = QUEST_RATE[q.kind] ?? QUEST_RATE.skill;
      const span = Math.max(0, Math.min(dt, q.ends - this.g.now + dt));
      let n = Math.round(rate * on.length * span * this.r.range(0.6, 1.3));
      while (n > 0 && q.state === 'open') {
        const k = Math.min(n, Math.max(1, Math.ceil(n / on.length)));
        this.questAdd(gd, q, this.r.pick(on).id, Math.min(k, q.need - q.have));
        n -= k;
      }
    }
  }

  private completeQuest(gd: Guild, q: GuildQuest) {
    q.have = q.need;
    q.state = 'done';
    q.next = this.g.now + this.r.range(...QUEST_GAP);
    gd.renown += 3;
    gd.questsDone = (gd.questsDone ?? 0) + 1;
    const text = questText(q);
    // the purse is new gold (faucet): a cut for the bank, the rest by contribution to members still in the guild
    const purse = questPurse(q);
    const bankCut = Math.round(purse * QUEST_BANK_CUT);
    const hands = Object.entries(q.by).filter(([ref, v]) => v > 0 && gd.members.includes(ref));
    const total = hands.reduce((t, [, v]) => t + v, 0);
    let paid = bankCut;
    gd.bank += bankCut;
    let mine = 0;
    for (const [ref, v] of hands) {
      const amt = Math.floor(((purse - bankCut) * v) / Math.max(1, total));
      if (!(amt > 0)) continue;
      paid += amt;
      if (isPlayerRef(ref)) {
        if (isMe(this.g, ref)) {
          mine = amt;
          this.g.p.gold += amt;
          this.g.p.stats.goldEarned += amt;
          continue;
        }
        // (R2-live: their share whoever's deed was the last, and in their mail when they are away)
        this.g.credit(ref, amt, 'guildquest');
        const pa = actorOf(this.g, ref);
        if (pa) this.g.withActor(pa, () => this.g.toast(`Guild quest complete! +${amt}g`, gd.color));
      } else {
        const a = this.sim.byId(ref);
        if (a) a.gold += amt;
        else paid -= amt;
      }
    }
    this.g.ledger('in', 'guildquest', paid);
    hands.sort((a, b) => b[1] - a[1]);
    const top = hands.length ? this.nameOf(hands[0][0]) : this.nameOf(gd.leader);
    const topA = hands.length ? this.sim.byId(hands[0][0]) : null;
    if (topA) this.sim.recordDeed(topA, `Led <${gd.tag}> through a guild quest: ${text}.`);
    if (!this.sim.isQuiet) this.g.say('', `<${gd.tag}> ${gd.name} completed a guild quest: ${text}. Top hand: ${top}.`, 'event', gd.color);
    this.say(gd, this.mate(gd), GUILD_LINES.questDone, { quest: text, top });
    if (mine > 0 && !this.sim.isQuiet) {
      this.g.toast(`Guild quest complete! +${mine}g`, gd.color);
      this.g.emit('gold');
    }
    this.g.emit('guild');
  }

  /** World boss slain: the guild whose members dealt the most damage earns a crown (prestige, chat). */
  onWorldBoss(boss: string, contrib: Iterable<[string, number]>) {
    const dmg = new Map<Guild, number>();
    let total = 0;
    for (const [ref, v] of contrib) {
      if (!(v > 0)) continue;
      total += v;
      const gd = this.guildOf(ref);
      if (gd) dmg.set(gd, (dmg.get(gd) ?? 0) + v);
    }
    const best = [...dmg.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!best || !(total > 0)) return;
    const [gd, v] = best;
    gd.crowns = (gd.crowns ?? 0) + 1;
    gd.renown += 3;
    if (!this.sim.isQuiet) this.g.say('', `👑 <${gd.tag}> ${gd.name} dealt the most damage to ${boss} (${Math.round((v / total) * 100)}%). Crowns: ${gd.crowns}.`, 'event', gd.color);
    this.say(gd, this.mate(gd), GUILD_LINES.boss, { boss });
    this.g.emit('guild');
  }

  // ------------------------------------------------------------------ naming
  private makeName(): { name: string; tag: string } {
    for (let i = 0; i < 20; i++) {
      const roll = this.r.next();
      const name =
        roll < 0.35
          ? `${this.r.pick(GUILD_GROUP)} of the ${this.r.pick(GUILD_ADJ)} ${this.r.pick(GUILD_NOUN)}`
          : roll < 0.65
            ? `The ${this.r.pick(GUILD_ADJ)} ${this.r.pick(GUILD_NOUN)}`
            : roll < 0.85
              ? `${this.r.pick(GUILD_NOUN)} ${this.r.pick(GUILD_GROUP)}`
              : `${this.r.pick(GUILD_GROUP)} of ${this.r.pick(GUILD_PLACE)}`;
      if (this.list.some((gd) => gd.name === name)) continue;
      // R2-live: on a chunked realm, no guild is named after what is closed there (its lines would name it)
      if (this.g.chunked && CLOSED_TALK.test(name)) continue;
      return { name, tag: this.makeTag(name) };
    }
    return { name: `Company ${this.S.nextId}`, tag: this.makeTag(`C${this.S.nextId}X`) };
  }
  private makeTag(name: string): string {
    const words = name.split(' ').filter((w) => w && !/^(of|the)$/i.test(w));
    let tag = words.map((w) => w[0]).join('').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4);
    const last = (words[words.length - 1] ?? 'GLD').replace(/[^A-Za-z]/g, '').toUpperCase();
    for (let i = 1; tag.length < 3 && i < last.length; i++) tag += last[i];
    while (tag.length < 3) tag += 'X';
    const taken = (t: string) => this.list.some((gd) => gd.tag === t);
    for (let i = 0; taken(tag) && i < 30; i++) tag = tag.slice(0, 2) + String.fromCharCode(65 + this.r.int(0, 25)) + (i > 10 ? String.fromCharCode(65 + this.r.int(0, 25)) : '');
    return tag;
  }

  private create(founder: string, ethos: GuildEthos, name: string, tag: string): Guild {
    const used = new Set(this.list.map((gd) => gd.color));
    const gd: Guild = {
      id: 'g' + this.S.nextId++,
      name,
      tag,
      color: GUILD_COLORS.find((c) => !used.has(c)) ?? this.r.pick(GUILD_COLORS),
      ethos,
      founded: this.g.now,
      founder: this.nameOf(founder),
      leader: founder,
      members: [founder],
      bank: 0,
      renown: 0,
    };
    this.list.push(gd);
    this.reindex();
    return gd;
  }

  // ------------------------------------------------------------------ simulation
  update(dt: number) {
    this.acc += dt;
    if (this.invite && this.g.now > this.invite.expires) this.declineInvite();
    this.inviteTimer -= dt;
    if (this.inviteTimer <= 0) {
      this.inviteTimer = this.r.range(400, 900);
      this.maybeInvitePlayer();
    }
    if (this.acc < TICK) return;
    this.tick(this.acc);
    this.acc = 0;
  }

  /** Coarse offline step (called from Sim.catchUp). */
  coarse(dt: number) {
    this.questCoarse(dt);
    this.charters.coarse(dt);
    this.tick(dt);
  }

  /** Advance guild life by `dt` seconds: prune, found, recruit, leave, dues, grants. */
  tick(dt: number) {
    const r = this.r;
    this.prune();
    this.contestRollover();
    this.questTick();
    this.feuds.tick(dt);
    this.charters.tick();
    const online = this.sim.online();
    // founding
    const rate = this.list.length < MIN_GUILDS ? 1 / 900 : this.list.length < MAX_GUILDS ? 1 / 14400 : 0;
    if (rate && r.chance(1 - Math.exp(-rate * dt))) {
      const cands = online.filter((a) => !this.byMember.has(a.id) && !loner(a) && a.gold >= FOUND_STAKE * 2 && totalLevel(a.xp) >= FOUND_TOTAL_LEVEL);
      if (cands.length) {
        cands.sort((a, b) => totalLevel(b.xp) + b.gold / 50 - (totalLevel(a.xp) + a.gold / 50));
        const f = cands[r.int(0, Math.min(2, cands.length - 1))];
        const { name, tag } = this.makeName();
        const gd = this.create(f.id, ETHOS_OF[f.personality] ?? 'wayfarers', name, tag);
        f.gold -= FOUND_STAKE;
        gd.bank += FOUND_STAKE;
        this.sim.recordDeed(f, `Founded the guild <${gd.tag}> ${gd.name}.`);
        if (!this.sim.isQuiet) this.g.say('', `${f.name} founded a new guild: <${gd.tag}> ${gd.name}.`, 'event', gd.color);
      }
    }
    // recruitment
    if (this.list.length) {
      const pJoin = 1 - Math.exp(-dt / 2400);
      for (const a of online) {
        if (this.byMember.has(a.id) || loner(a) || !r.chance(pJoin)) continue;
        const gd = this.bestGuildFor(a);
        if (gd) this.join(gd, a);
      }
    }
    // members drift away, dues, grants
    const pLeave = 1 - Math.exp(-dt / (86400 * 5));
    for (const gd of [...this.list]) {
      for (const id of [...gd.members]) {
        if (isPlayerRef(id) || id === gd.leader) continue;
        const a = this.sim.byId(id);
        if (a && r.chance(pLeave)) this.leaveAgent(gd, a);
      }
      for (const id of gd.members) {
        const a = isPlayerRef(id) ? null : this.sim.byId(id);
        if (!a || !a.online || !(a.gold > 60)) continue;
        const due = Math.min(a.gold * 0.01, 3) * (dt / 3600);
        if (!(due > 0)) continue;
        a.gold -= due;
        gd.bank += due;
      }
      const reserve = 150 + 60 * gd.members.length;
      // the hall comes first: agent-led guilds save up for their next upgrade
      const want = this.wantedUpgrade(gd);
      if (want && !isPlayerRef(gd.leader) && gd.bank >= want.cost + reserve * 0.5) this.buildHall(gd, want.line);
      const saving = want ? want.cost : 0;
      if (gd.bank > reserve * 1.5 + saving) {
        const needy = gd.members.map((m) => (isPlayerRef(m) ? null : this.sim.byId(m))).filter((a): a is AgentState => !!a);
        if (needy.length) {
          needy.sort((a, b) => levelForXp(a.xp.combat) - levelForXp(b.xp.combat));
          const to = needy[0];
          const amt = Math.round((gd.bank - reserve) * 0.5);
          gd.bank -= amt;
          to.gold += amt;
          const lead = this.sim.byId(gd.leader) ?? this.mate(gd, to.id);
          this.say(gd, lead && lead.online ? lead : this.mate(gd), GUILD_LINES.grant, { name: to.name, gold: amt });
        }
      }
    }
  }

  /** S3.6c: a deleted character is no member of any guild: one they led passes on, one they were alone in dissolves. */
  forget(ref: string) {
    const gd = this.list.find((x) => x.members.includes(ref));
    if (!gd) return;
    gd.members = gd.members.filter((m) => m !== ref);
    this.prune();
  }

  /** Drop members that left the realm; hand over leadership; dissolve empty guilds. */
  private prune() {
    // also heals damaged saves: one guild per member, no duplicates, finite banks
    const seen = new Set<string>();
    for (const gd of [...this.list]) {
      if (!Array.isArray(gd.members)) gd.members = [];
      if (!(Number.isFinite(gd.bank) && gd.bank >= 0)) gd.bank = 0;
      // prestige counters (renown, quests, crowns, laurels) only ever grow: a damaged one would stay NaN forever
      if (!(Number.isFinite(gd.renown) && gd.renown >= 0)) gd.renown = 0;
      for (const k of ['questsDone', 'crowns', 'laurels', 'feudsWon', 'charters', 'chartersWon'] as const) if (gd[k] !== undefined && !(Number.isFinite(gd[k]) && (gd[k] as number) >= 0)) gd[k] = 0;
      gd.members = gd.members.filter((m) => {
        if (seen.has(m) || (!isPlayerRef(m) && !this.sim.byId(m))) return false;
        seen.add(m);
        return true;
      });
      if (!gd.members.length) {
        this.dissolve(gd);
        continue;
      }
      if (!gd.members.includes(gd.leader)) {
        const next = gd.members.map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a).sort((a, b) => totalLevel(b.xp) - totalLevel(a.xp))[0];
        gd.leader = next ? next.id : gd.members[0];
        if (next) this.say(gd, next, GUILD_LINES.leader, { name: next.name });
      }
    }
    this.reindex();
  }

  private dissolve(gd: Guild) {
    // the leftover bank has nobody to go to: it leaves the realm
    if (gd.bank > 0) this.g.ledger('out', 'guild', gd.bank);
    gd.bank = 0;
    if (this.S.contest?.pts) delete this.S.contest.pts[gd.id];
    if (this.S.quests) delete this.S.quests[gd.id];
    this.feuds.onDissolve(gd);
    this.list.splice(this.list.indexOf(gd), 1);
    this.reindex();
  }

  /** Affinity: shared ethos, similar levels, a bit of room. */
  private bestGuildFor(a: AgentState): Guild | null {
    let best: Guild | null = null;
    let bs = 0;
    const tl = totalLevel(a.xp);
    for (const gd of this.list) {
      if (gd.members.length >= GUILD_CAP) continue;
      const avg = this.totalLevels(gd) / Math.max(1, gd.members.length);
      let s = 1 + (gd.ethos === ETHOS_OF[a.personality] ? 2 : 0) + (gd.ethos === 'wayfarers' ? 0.5 : 0);
      s *= Math.max(0.15, 1 - Math.abs(avg - tl) / 300);
      s *= 1 - gd.members.length / (GUILD_CAP + 4);
      s *= this.r.range(0.6, 1.4);
      if (s > bs) {
        bs = s;
        best = gd;
      }
    }
    return bs > 0.8 ? best : null;
  }

  /** Put an agent in a guild (exposed for tests). */
  join(gd: Guild, a: AgentState) {
    if (this.byMember.has(a.id) || gd.members.length >= GUILD_CAP) return;
    gd.members.push(a.id);
    this.reindex();
    this.sim.recordDeed(a, `Joined <${gd.tag}> ${gd.name}.`);
    if (a.online) {
      this.say(gd, a, GUILD_LINES.join);
      this.say(gd, this.mate(gd, a.id), GUILD_LINES.welcome, { name: a.name });
    }
  }

  private leaveAgent(gd: Guild, a: AgentState) {
    gd.members = gd.members.filter((m) => m !== a.id);
    this.reindex();
    this.sim.recordDeed(a, `Left <${gd.tag}> ${gd.name}.`);
    const m = this.mate(gd);
    this.say(gd, m, GUILD_LINES.leave, { name: a.name });
  }

  /** Called by Sim.recordDeed: guildmates react to real deeds on the [Guild] channel. */
  onDeed(a: AgentState, text: string) {
    const gd = this.guildOf(a.id);
    if (!gd) return;
    let m: RegExpMatchArray | null;
    if ((m = text.match(/^Reached (.+) (\d+)\.$/))) {
      const lvl = Number(m[2]);
      if (lvl % 5 !== 0 && lvl < 40) return;
      gd.renown++;
      if (a.online) this.say(gd, this.mate(gd, a.id), GUILD_LINES.level, { name: a.name, skill: m[1].toLowerCase(), lvl }, true);
    } else if ((m = text.match(/^Found .*(\[[^\]]+\])/))) {
      gd.renown += 2;
      if (!a.online) return;
      if (this.r.chance(0.5)) this.say(gd, a, GUILD_LINES.ownLoot, { item: m[1] }, true);
      else this.say(gd, this.mate(gd, a.id), GUILD_LINES.loot, { name: a.name, item: m[1] }, true);
    } else if ((m = text.match(/^Slew the elite (.+)\.$/))) {
      gd.renown += 2;
      if (a.online) this.say(gd, this.mate(gd, a.id), GUILD_LINES.elite, { name: a.name, mob: m[1] }, true);
    }
  }

  // ------------------------------------------------------------------ the player
  private maybeInvitePlayer() {
    // (a realm of many has one of these offers, and nobody acting to get it: closed there, the panel says so)
    if (!isPlayerRef(this.g.actor.ref) || this.invite || this.playerGuild || this.sim.isQuiet) return;
    if (totalLevel(this.g.p.xp) < INVITE_TOTAL_LEVEL) return;
    const open = this.list.filter((gd) => gd.members.length < GUILD_CAP && !this.declined.has(gd.id) && this.sim.byId(gd.leader)?.online);
    if (!open.length) return;
    const gd = this.r.pick(open);
    this.invite = { guild: gd, expires: this.g.now + 90 };
    this.g.emit('guildInvite', gd, this.nameOf(gd.leader));
  }

  acceptInvite(): boolean {
    const inv = this.invite;
    this.invite = null;
    if (!inv || this.playerGuild || !this.list.includes(inv.guild) || inv.guild.members.length >= GUILD_CAP) return (this.g.emit('guild'), false);
    this.playerJoin(inv.guild);
    return true;
  }
  declineInvite() {
    if (this.invite) this.declined.add(this.invite.guild.id);
    this.invite = null;
    this.g.emit('guild');
  }

  private playerJoin(gd: Guild) {
    gd.members.push(refOf(this.g));
    this.reindex();
    this.g.system(`You joined <${gd.tag}> ${gd.name}.`);
    this.say(gd, this.mate(gd), GUILD_LINES.playerJoin, { name: this.g.p.name });
    this.g.emit('guild');
  }

  /** Register a new guild led by the player. Returns an error message, or null on success. */
  found(rawName: string): string | null {
    if (this.playerGuild) return 'You are already in a guild.';
    const name = sanitizeGuildName(rawName);
    if (!name) return 'Pick a name of 3-24 letters, digits, spaces, apostrophes or dashes.';
    if (this.list.some((gd) => gd.name.toLowerCase() === name.toLowerCase())) return 'That name is taken.';
    if (this.g.p.gold < PLAYER_FOUND_FEE) return `Founding a guild costs ${PLAYER_FOUND_FEE}g.`;
    this.g.p.gold -= PLAYER_FOUND_FEE;
    this.g.ledger('out', 'guild', PLAYER_FOUND_FEE);
    this.invite = null;
    const gd = this.create(refOf(this.g), 'wayfarers', name, this.makeTag(name));
    this.g.system(`You founded <${gd.tag}> ${gd.name}. Adventurers may ask to join.`);
    if (!this.sim.isQuiet) this.g.say('', `${this.g.p.name} founded a new guild: <${gd.tag}> ${gd.name}.`, 'event', gd.color);
    this.g.emit('gold');
    this.g.emit('guild');
    return null;
  }

  leave() {
    const gd = this.playerGuild;
    if (!gd) return;
    gd.members = gd.members.filter((m) => !isMe(this.g, m));
    this.g.system(`You left <${gd.tag}> ${gd.name}.`);
    this.prune();
    this.g.emit('guild');
  }
}
