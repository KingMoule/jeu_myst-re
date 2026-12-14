import { RNG } from '../core/rng';
import { CHAIN_LINES, CHAIN_THEMES } from '../data/guilds';
import type { SkillId } from '../data/skills';
import type { Game } from './game';
import { QUEST_RATE, questPurse, questText, type Guild, type GuildQuest, type Guilds, type GuildsSave } from './guilds';
import type { Sim } from './sim';
import type { AgentState } from './state';

/**
 * Guilds 4.0 — quest chains and inter-guild quest races.
 *
 * Chains: when a guild posts a quest it may take on a themed chain of three linked quests (gather → craft → march…);
 * each step is an ordinary guild quest (same purse, same renown) whose kind the chain sets. Finishing the last step
 * pays a bonus purse (a faucet, ledger `guildchain`: a cut for the bank, the rest by members' contribution over the
 * whole chain) and extra renown. A lapsed step breaks the chain.
 *
 * Races: now and then two guilds of similar size are called to race for the same objective. Members' real deeds
 * (agents, and the player's when in one of the two guilds) move their side; the first to reach the mark wins renown,
 * a race pennant and a prize for its bank (ledger `guildrace`). If the bell rings first, the side further along takes
 * the pennant without the prize.
 *
 * This subsystem rolls its own seeded dice, so the realm's shared RNG stream is untouched by it.
 */

export const CHAIN_STEPS = 3;
/** Chance that a guild takes on a chain when it posts a quest while not on one. */
export const CHAIN_CHANCE = 0.4;
/** Extra renown for a completed chain (each step already gives the usual quest renown). */
export const CHAIN_RENOWN = 6;
/** Share of the chain bonus that goes to the guild bank. */
export const CHAIN_BANK_CUT = 0.4;
/** Chain bonus: a base plus a share of the steps' purses. */
export const chainBonus = (purses: number) => Math.round(60 + 0.6 * Math.max(0, purses));

/** Race length (world seconds). */
export const RACE_LEN = 90 * 60;
/** Calm between two races (world seconds). */
export const RACE_GAP = 3 * 3600;
export const RACE_RENOWN = 4;
/** Prize for the winner's bank (ledger `guildrace`). */
export const racePrize = (need: number) => Math.round(80 + need * 1.5);
const HISTORY_CAP = 6;
const RACE_COLOR = '#9fe0ff';
const CHAIN_COLOR = '#ffd47a';

export interface GuildChain {
  /** Index into CHAIN_THEMES. */
  theme: number;
  name: string;
  /** Steps completed so far (0..CHAIN_STEPS-1 while running). */
  step: number;
  started: number;
  /** Contributions over the completed steps, per member ref. */
  by: Record<string, number>;
  /** Sum of the completed steps' purses. */
  purses: number;
}
export interface ChainResult {
  t: number;
  tag: string;
  gname: string;
  color: string;
  chain: string;
  bonus: number;
  top: string;
}
export interface GuildRace {
  a: string;
  b: string;
  tagA: string;
  tagB: string;
  kind: GuildQuest['kind'];
  skill?: SkillId;
  zone?: number;
  need: number;
  /** Progress per guild id. */
  have: Record<string, number>;
  /** Contributions per member ref. */
  by: Record<string, number>;
  start: number;
  ends: number;
}
export interface RaceResult {
  t: number;
  goal: string;
  tagA: string;
  colorA: string;
  tagB: string;
  colorB: string;
  haveA: number;
  haveB: number;
  need: number;
  /** 'a', 'b' or '' when nobody moved. */
  winner: 'a' | 'b' | '';
  /** True when the time ran out (won on progress, no prize). */
  bell: boolean;
}

export interface ChainStep {
  kind: GuildQuest['kind'];
  /** 1-based step number. */
  no: number;
  of: number;
  chain: string;
  label: string;
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isKind = (k: unknown): k is GuildQuest['kind'] => k === 'skill' || k === 'slay' || k === 'craft';

export const raceText = (r: GuildRace) => questText({ kind: r.kind, skill: r.skill, zone: r.zone, need: r.need } as GuildQuest);

export class QuestChains {
  /** Own seeded dice (not the realm's shared stream). */
  readonly r: RNG;

  constructor(
    private g: Game,
    private sim: Sim,
    private guilds: Guilds,
  ) {
    this.r = new RNG((((g.s.seed | 0) * 2654435761) ^ 0xc4a17e5) >>> 0);
  }

  private get S(): GuildsSave {
    return this.guilds.S;
  }
  private byId(id: string): Guild | undefined {
    return this.guilds.list.find((gd) => gd.id === id);
  }

  // ------------------------------------------------------------------ chains
  get chains(): Record<string, GuildChain> {
    const S = this.S;
    if (!S.chains || typeof S.chains !== 'object' || Array.isArray(S.chains)) S.chains = {};
    return S.chains;
  }
  /** The guild's running chain, repaired or dropped if damaged. */
  chainOf(gd: Guild | null): GuildChain | null {
    if (!gd) return null;
    const c = this.chains[gd.id];
    if (!c) return null;
    const ok = typeof c === 'object' && fin(c.theme) && CHAIN_THEMES[c.theme] && fin(c.step) && c.step >= 0 && c.step < CHAIN_STEPS;
    if (!ok) {
      delete this.chains[gd.id];
      return null;
    }
    if (typeof c.name !== 'string' || !c.name) c.name = CHAIN_THEMES[c.theme].name;
    c.step = Math.floor(c.step);
    if (!fin(c.purses) || c.purses < 0) c.purses = 0;
    if (!fin(c.started)) c.started = this.g.now;
    if (!c.by || typeof c.by !== 'object' || Array.isArray(c.by)) c.by = {};
    for (const k of Object.keys(c.by)) if (!(fin(c.by[k]) && c.by[k] > 0)) delete c.by[k];
    return c;
  }
  get chainLog(): ChainResult[] {
    const S = this.S;
    if (!Array.isArray(S.chainLog)) S.chainLog = [];
    S.chainLog = S.chainLog.filter((x) => x && typeof x === 'object' && fin(x.t) && typeof x.tag === 'string' && typeof x.chain === 'string');
    return S.chainLog;
  }
  /** The step a chain shows for its current position. */
  stepOf(c: GuildChain): ChainStep {
    const th = CHAIN_THEMES[c.theme];
    return { kind: th.kinds[c.step], no: c.step + 1, of: CHAIN_STEPS, chain: c.name, label: th.steps[c.step] };
  }

  /** A quest is being posted: the chain's next step (starting a chain now and then), or null for a plain quest. */
  onPost(gd: Guild): ChainStep | null {
    let c = this.chainOf(gd);
    if (!c) {
      if (gd.members.length < 2 || !this.r.chance(CHAIN_CHANCE)) return null;
      c = this.begin(gd);
    }
    return this.stepOf(c);
  }
  /** Start a chain for a guild (exposed for tests). */
  begin(gd: Guild, theme = this.r.int(0, CHAIN_THEMES.length - 1)): GuildChain {
    const c: GuildChain = { theme, name: CHAIN_THEMES[theme].name, step: 0, started: this.g.now, by: {}, purses: 0 };
    this.chains[gd.id] = c;
    return c;
  }
  /** [Guild] line for a freshly posted chain step. */
  announceStep(gd: Guild, step: ChainStep) {
    this.guildSay(gd, step.no === 1 ? CHAIN_LINES.begin : CHAIN_LINES.next, { chain: step.chain, step: step.label, no: step.no });
  }

  /** A guild quest was completed: if it was the chain's step, the chain moves on (or pays out). */
  onDone(gd: Guild, q: GuildQuest) {
    const c = this.chainOf(gd);
    if (!c || q.chain !== c.step + 1) return;
    for (const [ref, v] of Object.entries(q.by)) if (fin(v) && v > 0) c.by[ref] = (c.by[ref] ?? 0) + v;
    c.purses += questPurse(q);
    c.step++;
    if (c.step >= CHAIN_STEPS) this.complete(gd, c);
  }
  /** A guild quest lapsed: a chain step lost breaks the chain. */
  onLapse(gd: Guild, q: GuildQuest) {
    const c = this.chainOf(gd);
    if (!c || q.chain !== c.step + 1) return;
    delete this.chains[gd.id];
    this.guildSay(gd, CHAIN_LINES.broken, { chain: c.name, no: q.chain });
    if (gd.members.includes('player') && !this.sim.isQuiet) this.g.system(`Your guild's quest chain "${c.name}" broke at step ${q.chain}.`, CHAIN_COLOR);
  }

  private complete(gd: Guild, c: GuildChain) {
    const g = this.g;
    delete this.chains[gd.id];
    gd.chainsDone = (gd.chainsDone ?? 0) + 1;
    gd.renown += CHAIN_RENOWN;
    // the bonus is new gold (faucet): a cut for the bank, the rest by contribution over the whole chain
    const bonus = chainBonus(c.purses);
    const bankCut = Math.round(bonus * CHAIN_BANK_CUT);
    const hands = Object.entries(c.by).filter(([ref, v]) => v > 0 && gd.members.includes(ref));
    const total = hands.reduce((t, [, v]) => t + v, 0);
    gd.bank += bankCut;
    let paid = bankCut;
    let mine = 0;
    for (const [ref, v] of hands) {
      const amt = Math.floor(((bonus - bankCut) * v) / Math.max(1, total));
      if (!(amt > 0)) continue;
      if (ref === 'player') {
        mine = amt;
        g.p.gold += amt;
        g.p.stats.goldEarned += amt;
        paid += amt;
      } else {
        const a = this.sim.byId(ref);
        if (!a) continue;
        a.gold += amt;
        paid += amt;
      }
    }
    g.ledger('in', 'guildchain', paid);
    hands.sort((x, y) => y[1] - x[1]);
    const top = hands.length ? this.guilds.nameOf(hands[0][0]) : this.guilds.nameOf(gd.leader);
    const topA = hands.length ? this.sim.byId(hands[0][0]) : this.sim.byId(gd.leader);
    if (topA) this.sim.recordDeed(topA, `Carried <${gd.tag}> through the quest chain "${c.name}".`);
    const log = this.chainLog;
    log.push({ t: Math.round(g.now), tag: gd.tag, gname: gd.name, color: gd.color, chain: c.name, bonus, top });
    if (log.length > HISTORY_CAP) log.splice(0, log.length - HISTORY_CAP);
    if (!this.sim.isQuiet) {
      g.say('', `📜 <${gd.tag}> ${gd.name} completed the quest chain "${c.name}" (${CHAIN_STEPS} steps). Bonus purse: ${bonus.toLocaleString()}g. Top hand: ${top}.`, 'event', gd.color);
      this.guildSay(gd, CHAIN_LINES.done, { chain: c.name, top });
      if (mine > 0) {
        g.toast(`Quest chain complete! +${mine}g`, gd.color);
        g.emit('gold');
      }
    }
    g.emit('guild');
  }

  // ------------------------------------------------------------------ races
  /** The running race, repaired or dropped if damaged. */
  get race(): GuildRace | null {
    const R = this.S.race;
    if (!R) return null;
    const ok =
      typeof R === 'object' &&
      typeof R.a === 'string' &&
      typeof R.b === 'string' &&
      R.a !== R.b &&
      isKind(R.kind) &&
      fin(R.need) &&
      R.need > 0 &&
      fin(R.start) &&
      fin(R.ends) &&
      this.byId(R.a) &&
      this.byId(R.b);
    if (!ok) {
      this.S.race = undefined;
      return null;
    }
    R.ends = Math.min(R.ends, R.start + RACE_LEN);
    if (!R.have || typeof R.have !== 'object' || Array.isArray(R.have)) R.have = {};
    for (const id of [R.a, R.b]) R.have[id] = fin(R.have[id]) ? Math.max(0, Math.min(R.need, R.have[id])) : 0;
    for (const k of Object.keys(R.have)) if (k !== R.a && k !== R.b) delete R.have[k];
    if (!R.by || typeof R.by !== 'object' || Array.isArray(R.by)) R.by = {};
    for (const k of Object.keys(R.by)) if (!(fin(R.by[k]) && R.by[k] > 0)) delete R.by[k];
    return R;
  }
  get raceLog(): RaceResult[] {
    const S = this.S;
    if (!Array.isArray(S.races)) S.races = [];
    S.races = S.races.filter((x) => x && typeof x === 'object' && fin(x.t) && fin(x.haveA) && fin(x.haveB) && typeof x.tagA === 'string' && typeof x.tagB === 'string');
    return S.races;
  }
  /** Scoreboard of the running race. */
  raceScore(): { a: Guild; b: Guild; ha: number; hb: number; need: number; goal: string; left: number } | null {
    const R = this.race;
    if (!R) return null;
    return { a: this.byId(R.a)!, b: this.byId(R.b)!, ha: R.have[R.a], hb: R.have[R.b], need: R.need, goal: raceText(R), left: Math.max(0, R.ends - this.g.now) };
  }
  /** The racing guild's objective of a kind (agents lean towards it), or null. */
  raceGoal(gd: Guild | null, kind: 'skill'): SkillId | null;
  raceGoal(gd: Guild | null, kind: 'slay'): number | null;
  raceGoal(gd: Guild | null, kind: 'skill' | 'slay'): SkillId | number | null {
    const R = gd && this.S.race;
    if (!R || (R.a !== gd!.id && R.b !== gd!.id) || R.kind !== kind || this.g.now >= R.ends) return null;
    return (kind === 'skill' ? R.skill : R.zone) ?? null;
  }

  /** Guilds that can race: at least two members. */
  private racers(): Guild[] {
    return this.guilds.list.filter((gd) => gd.members.length >= 2);
  }

  /** Live every ~20s and per catch-up step: call races, end them on the bell. */
  tick(dt: number) {
    const now = this.g.now;
    const R = this.race;
    if (R) {
      // a side already at the mark (a repaired save) wins; otherwise the bell ends it
      const done = [R.a, R.b].find((id) => R.have[id] >= R.need);
      if (done) this.resolve(R, this.byId(done)!);
      else if (now >= R.ends) this.resolve(R, null);
      return;
    }
    if (fin(this.S.raceNext) && now < this.S.raceNext) return;
    if (!fin(this.S.raceNext)) {
      // first race of a realm (or an old save): not straight away
      this.S.raceNext = now + this.r.range(0.25, 0.75) * RACE_GAP;
      return;
    }
    const pool = this.racers();
    if (pool.length < 2 || !this.r.chance(1 - Math.exp(-dt / 2400))) return;
    const a = this.r.pick(pool);
    // the rival: the guild closest in size (a fair race), a little luck on ties
    const b = pool.filter((x) => x !== a).sort((x, y) => Math.abs(x.members.length - a.members.length) + this.r.next() * 0.5 - (Math.abs(y.members.length - a.members.length) + this.r.next() * 0.5))[0];
    this.startRace(a, b);
  }

  /** Two guilds are called to race (exposed for tests). */
  startRace(ga: Guild, gb: Guild, kind: GuildQuest['kind'] = this.r.pick(['skill', 'skill', 'slay', 'slay', 'craft'] as const)): GuildRace {
    const g = this.g;
    const now = g.now;
    // the objective suits the first guild (a zone its members can hunt, a skill they practise)
    const o = this.guilds.makeQuest(ga, kind, this.r);
    const n = (ga.members.length + gb.members.length) / 2;
    const need = Math.max(15, Math.min(250, Math.round((QUEST_RATE[kind] * RACE_LEN * n * 0.36 * this.r.range(0.85, 1.15)) / 5) * 5));
    const R: GuildRace = { a: ga.id, b: gb.id, tagA: ga.tag, tagB: gb.tag, kind, skill: o.skill, zone: o.zone, need, have: { [ga.id]: 0, [gb.id]: 0 }, by: {}, start: now, ends: now + RACE_LEN };
    if (kind !== 'skill') delete R.skill;
    if (kind !== 'slay') delete R.zone;
    this.S.race = R;
    const goal = raceText(R);
    if (!this.sim.isQuiet) {
      g.say('', `🏁 A guild race is called: <${ga.tag}> ${ga.name} vs <${gb.tag}> ${gb.name}. First to ${goal.charAt(0).toLowerCase() + goal.slice(1)} wins (${RACE_LEN / 60} min).`, 'event', RACE_COLOR);
      for (const [gd, foe] of [[ga, gb], [gb, ga]] as const) {
        const who = this.onlineMember(gd);
        if (who) this.worldSay(who, CHAIN_LINES.raceGo, { tag: `<${gd.tag}>`, foe: foe.tag }, [2, 6]);
      }
      const mine = this.guilds.playerGuild;
      if (mine === ga || mine === gb) {
        const foe = mine === ga ? gb : ga;
        g.system(`Your guild is racing <${foe.tag}> ${foe.name}: ${goal}. Your deeds count for <${mine.tag}>.`, RACE_COLOR);
      }
    }
    g.emit('guild');
    return R;
  }

  /** A member's real deed moves their side of the race (live; offline uses coarse()). */
  credit(gd: Guild, ref: string, skill: SkillId) {
    const R = this.S.race;
    if (!R || (R.a !== gd.id && R.b !== gd.id) || this.g.now >= R.ends) return;
    if (!this.guilds.deedFits(R, ref, skill)) return;
    if (!R.have || typeof R.have !== 'object') return;
    R.have[gd.id] = (fin(R.have[gd.id]) ? R.have[gd.id] : 0) + 1;
    R.by[ref] = (R.by[ref] ?? 0) + 1;
    if (ref === 'player') this.g.emit('guild');
    if (R.have[gd.id] >= R.need) this.resolve(R, gd);
  }

  /** Offline: online members of both sides chip away at the objective; the quicker side crosses first. */
  coarse(dt: number) {
    const R = this.race;
    if (!R) return;
    const span = Math.max(0, Math.min(dt, R.ends - this.g.now + dt));
    const rate = QUEST_RATE[R.kind];
    const gain: Record<string, { n: number; on: AgentState[] }> = {};
    for (const id of [R.a, R.b]) {
      const gd = this.byId(id)!;
      const on = gd.members.map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
      gain[id] = { n: on.length ? Math.round(rate * on.length * span * this.r.range(0.6, 1.3)) : 0, on };
    }
    // who would get there first within this step (fraction of the step needed to finish)
    const frac = (id: string) => (gain[id].n > 0 ? (R.need - R.have[id]) / gain[id].n : Infinity);
    const fa = frac(R.a);
    const fb = frac(R.b);
    const first = fa <= 1 || fb <= 1 ? (fa <= fb ? R.a : R.b) : null;
    for (const id of [R.a, R.b]) {
      const { n, on } = gain[id];
      const add = id === first ? R.need - R.have[id] : Math.min(n, R.need - R.have[id] - 1);
      if (!(add > 0)) continue;
      R.have[id] += add;
      let left = add;
      while (left > 0 && on.length) {
        const k = Math.min(left, Math.max(1, Math.ceil(add / on.length)));
        const who = this.r.pick(on).id;
        R.by[who] = (R.by[who] ?? 0) + k;
        left -= k;
      }
    }
    if (first) this.resolve(R, this.byId(first)!);
  }

  /** The race ends: `won` crossed the line first, or null when the bell rang. */
  private resolve(R: GuildRace, won: Guild | null) {
    const g = this.g;
    this.S.race = undefined;
    this.S.raceNext = g.now + RACE_GAP * this.r.range(0.8, 1.3);
    const ga = this.byId(R.a)!;
    const gb = this.byId(R.b)!;
    const ha = R.have[R.a] ?? 0;
    const hb = R.have[R.b] ?? 0;
    const bell = !won;
    const w = won ?? (ha > hb ? ga : hb > ha ? gb : null);
    const l = w === ga ? gb : ga;
    const goal = raceText(R);
    let prize = 0;
    if (w) {
      w.racesWon = (w.racesWon ?? 0) + 1;
      w.renown += bell ? Math.ceil(RACE_RENOWN / 2) : RACE_RENOWN;
      if (!bell) {
        prize = racePrize(R.need);
        w.bank += prize;
        g.ledger('in', 'guildrace', prize);
      }
      const hands = Object.entries(R.by).filter(([ref]) => w.members.includes(ref)).sort((x, y) => y[1] - x[1]);
      const top = hands.length ? this.sim.byId(hands[0][0]) : null;
      if (top) this.sim.recordDeed(top, `Led <${w.tag}> to win a guild race against <${l.tag}>.`);
    }
    const log = this.raceLog;
    log.push({ t: Math.round(g.now), goal, tagA: ga.tag, colorA: ga.color, tagB: gb.tag, colorB: gb.color, haveA: ha, haveB: hb, need: R.need, winner: w === ga ? 'a' : w === gb ? 'b' : '', bell });
    if (log.length > HISTORY_CAP) log.splice(0, log.length - HISTORY_CAP);
    if (!this.sim.isQuiet) {
      if (!w) g.say('', `🏁 The guild race between <${ga.tag}> and <${gb.tag}> ran out of time with nobody ahead.`, 'event', RACE_COLOR);
      else if (bell) g.say('', `🏁 Time! <${w.tag}> ${w.name} was furthest along (${Math.max(ha, hb)}/${R.need}) and takes the race against <${l.tag}>.`, 'event', RACE_COLOR);
      else g.say('', `🏁 <${w.tag}> ${w.name} won the guild race against <${l.tag}> ${l.name}, ${Math.max(ha, hb)} to ${Math.min(ha, hb)}. Prize for their bank: ${prize.toLocaleString()}g.`, 'event', RACE_COLOR);
      if (w) {
        const ww = this.onlineMember(w);
        const lw = this.onlineMember(l);
        if (ww) this.worldSay(ww, CHAIN_LINES.raceWin, { tag: `<${w.tag}>`, foe: l.tag }, [2, 5]);
        if (lw && this.r.chance(0.6)) this.worldSay(lw, CHAIN_LINES.raceLose, { foe: w.tag }, [5, 9]);
      }
      const mine = this.guilds.playerGuild;
      if (mine === ga || mine === gb) g.system(!w ? 'Your guild race ended with nobody ahead.' : mine === w ? `Your guild won the race${prize ? ` (+${prize}g to the bank)` : ''}!` : `Your guild lost the race to <${w.tag}>.`, RACE_COLOR);
    }
    g.emit('guild');
  }

  /** A guild dissolved: its chain ends, its race is called off. */
  onDissolve(gd: Guild) {
    if (this.S.chains) delete this.S.chains[gd.id];
    const R = this.S.race;
    if (R && (R.a === gd.id || R.b === gd.id)) {
      this.S.race = undefined;
      this.S.raceNext = this.g.now + RACE_GAP;
    }
  }

  // ------------------------------------------------------------------ chat helpers (own dice)
  private onlineMember(gd: Guild): AgentState | null {
    const on = gd.members.filter((m) => m !== 'player').map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
    return on.length ? this.r.pick(on) : null;
  }
  private fill(t: string, vars: Record<string, string | number>) {
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    return t;
  }
  private worldSay(from: AgentState, lines: string[], vars: Record<string, string | number>, delay: [number, number]) {
    if (this.sim.isQuiet || !from.online) return;
    this.sim.queueLine(from.name, this.fill(this.r.pick(lines), vars), this.r.range(delay[0], delay[1]), 'world');
  }
  /** [Guild] channel: only the player's guild is heard. */
  private guildSay(gd: Guild, lines: string[], vars: Record<string, string | number>) {
    if (this.sim.isQuiet || !gd.members.includes('player')) return;
    const lead = this.sim.byId(gd.leader);
    const from = lead?.online ? lead : this.onlineMember(gd);
    if (!from) return;
    this.g.say(from.name, this.fill(this.r.pick(lines), { tag: gd.tag, ...vars }), 'guild', gd.color);
  }
}
