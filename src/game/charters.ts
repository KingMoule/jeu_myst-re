import { RNG } from '../core/rng';
import { CHARTER_LINES, CHARTER_THEMES, type CharterKind } from '../data/guilds';
import { MAT, NODE_DEFS } from '../data/items';
import { ZONES } from '../data/monsters';
import { levelForXp, SKILL_BY_ID, type SkillId } from '../data/skills';
import { isMe, isPlayerRef, refOf } from './actor';
import type { Game } from './game';
import type { Guild, Guilds } from './guilds';
import { countMat, removeMat } from './inventory';
import type { Sim } from './sim';
import { Prio } from './chatdirector';
import type { AgentState } from './state';

/**
 * Guilds 4.0 — guild charters. While the player belongs to a guild, the Guild Hall hands that guild a charter:
 * a chain of three linked tasks (gather, slay in a zone, craft, deliver a material) done one after the other.
 * Every member's real deeds move the current step along (agents too: their gathering XP counts as loads sent
 * to the hall for a delivery step); the player can also hand in the material from their bags.
 * Each step pays a purse (new gold, ledger `charter`): a cut for the bank, the rest by contribution. Sealing the
 * chain pays a bigger seal purse and renown. A rival guild races the same charter with its own members' deeds:
 * the first guild to seal it wins a race bonus and the realm hears about it. Then a new charter comes after a rest.
 *
 * Charters only exist around the player's guild, and use their own RNG: the rest of the realm's randomness
 * (and every sim without the player in a guild) is untouched.
 */

export interface CharterStep {
  kind: CharterKind;
  /** gather: the skill; deliver: the skill whose loads count for agents. */
  skill?: SkillId;
  zone?: number;
  /** deliver: the material wanted. */
  mat?: string;
  need: number;
}
export interface CharterSide {
  guild: string;
  tag: string;
  /** Current step index (3 = sealed). */
  step: number;
  have: number;
  /** Contributions to the current step (member ref -> amount). */
  by: Record<string, number>;
  /** World time the side sealed the chain. */
  sealed?: number;
}
export interface GuildCharter {
  theme: number;
  steps: CharterStep[];
  posted: number;
  ends: number;
  state: 'open' | 'rest';
  /** sides[0] is the player's guild; sides[1] the rival racing it (optional). */
  sides: CharterSide[];
  /** Tag of the guild that sealed first (the race winner). */
  winner?: string;
  /** While resting: when the next charter goes up. */
  next?: number;
  /** How the last charter ended (for the panel). */
  last?: 'won' | 'lost' | 'sealed' | 'lapsed';
}

/** How long a charter stays open (world seconds). */
export const CHARTER_TIME = 10 * 3600;
const CHARTER_GAP: [number, number] = [1200, 2700];
/** Expected progress per online agent member per second (same scale as guild quests). */
const RATE: Record<CharterKind, number> = { gather: 0.0035, slay: 0.0045, craft: 0.002, deliver: 0.0035 };
/** Share of each purse that goes to the guild bank. */
export const CHARTER_BANK_CUT = 0.25;
/** Extra share of the seal purse for the first guild to seal (race bonus). */
export const RACE_BONUS = 0.5;
const GATHER: SkillId[] = (['logging', 'mining', 'fishing', 'herbalism'] as SkillId[]).filter((s) => SKILL_BY_ID[s]);

export function charterName(c: GuildCharter): string {
  return CHARTER_THEMES[c.theme]?.name ?? 'A Guild Charter';
}
export function stepTitle(c: GuildCharter, i: number): string {
  return CHARTER_THEMES[c.theme]?.steps[i] ?? `Task ${i + 1}`;
}
export function stepText(s: CharterStep): string {
  if (s.kind === 'slay') return `Defeat ${s.need} monsters in ${ZONES[s.zone ?? 1]?.name ?? 'the wilds'}`;
  if (s.kind === 'craft') return `Craft ${s.need} goods at the town's stations`;
  if (s.kind === 'deliver') return `Deliver ${s.need} ${MAT[s.mat ?? '']?.name ?? 'materials'} to the hall`;
  return `Gather ${s.need} times with ${SKILL_BY_ID[s.skill as SkillId]?.name ?? 'any gathering skill'}`;
}
/** Gold a finished step pays (members + bank). */
export const stepPurse = (s: CharterStep) => Math.round(40 + s.need * (s.kind === 'slay' ? 1 + (s.zone ?? 1) * 0.5 : s.kind === 'craft' ? 3 : s.kind === 'deliver' ? 1 + (MAT[s.mat ?? '']?.baseValue ?? 4) * 0.3 : 1.5));
/** Gold for sealing the chain (on top of the last step's purse). */
export const sealPurse = (c: GuildCharter) => Math.round(c.steps.reduce((t, s) => t + stepPurse(s), 0) * 0.6);

export class Charters {
  private r: RNG;
  private lastPitch = -999;

  constructor(
    private g: Game,
    private sim: Sim,
    private G: Guilds,
  ) {
    this.r = new RNG((0x5eaed ^ Math.floor(Number(g.s.time) || 0) ^ ((g.s.seed ?? 0) * 31)) >>> 0);
  }

  /** The current charter, repaired (or dropped) if damaged. */
  get cur(): GuildCharter | null {
    const S = this.G.S;
    const c = S.charter;
    if (!c) return null;
    const ok =
      typeof c === 'object' &&
      CHARTER_THEMES[c.theme] &&
      Array.isArray(c.steps) &&
      (c.state === 'rest' || (c.steps.length === 3 && c.steps.every((s) => s && Number.isFinite(s.need) && s.need > 0))) &&
      Array.isArray(c.sides) &&
      c.sides.length >= 1 &&
      c.sides.every((sd) => sd && typeof sd === 'object' && typeof sd.guild === 'string') &&
      Number.isFinite(c.ends) &&
      (c.state === 'open' || c.state === 'rest');
    if (!ok) {
      delete S.charter;
      return null;
    }
    for (const sd of c.sides) {
      if (!sd.by || typeof sd.by !== 'object' || Array.isArray(sd.by)) sd.by = {};
      for (const k of Object.keys(sd.by)) if (!(typeof sd.by[k] === 'number' && Number.isFinite(sd.by[k]) && sd.by[k] > 0)) delete sd.by[k];
      if (!(Number.isInteger(sd.step) && sd.step >= 0 && sd.step <= 3)) sd.step = 0;
      if (!Number.isFinite(sd.have)) sd.have = 0;
      if (sd.step < 3 && c.steps[sd.step]) sd.have = Math.max(0, Math.min(sd.have, c.steps[sd.step].need));
    }
    return c;
  }
  guildById(id: string): Guild | null {
    return this.G.list.find((gd) => gd.id === id) ?? null;
  }
  /** The side a guild plays in the current open charter. */
  sideOf(gd: Guild | null): CharterSide | null {
    const c = this.cur;
    if (!c || !gd || c.state !== 'open') return null;
    return c.sides.find((s) => s.guild === gd.id) ?? null;
  }

  // ------------------------------------------------------------------ lifecycle
  tick() {
    const pg = this.G.playerGuild;
    let c = this.cur;
    if (!pg) {
      if (c) delete this.G.S.charter;
      return;
    }
    if (c && c.sides[0].guild !== pg.id) {
      // the player changed guilds: the old charter stays with the old guild
      delete this.G.S.charter;
      c = null;
    }
    const now = this.g.now;
    if (!c) {
      // the first charter comes a little after joining: only the timer is kept until then
      this.G.S.charter = { theme: 0, steps: [], posted: now, ends: now, state: 'rest', sides: [{ guild: pg.id, tag: pg.tag, step: 0, have: 0, by: {} }], next: now + this.r.range(60, 600) };
      return;
    }
    // a rival that dissolved drops out of the race
    if (c.sides.length > 1 && !this.guildById(c.sides[1].guild)) c.sides.length = 1;
    if (c.state === 'open' && now > c.ends) this.close(c, c.winner ? (c.winner === pg.tag ? 'won' : 'lost') : 'lapsed');
    else if (c.state === 'rest' && now >= (Number.isFinite(c.next) ? (c.next as number) : 0)) this.post(pg);
  }

  /** Draw up a new charter for the player's guild, raced by the rival closest in strength. */
  post(pg: Guild): GuildCharter {
    const r = this.r;
    // R2-live: a hunt names one of the solo map's zones; the realm draws among the charters without one
    const themes = CHARTER_THEMES.map((_, i) => i).filter((i) => !this.g.chunked || !CHARTER_THEMES[i].kinds.includes('slay'));
    const theme = themes[r.int(0, themes.length - 1)];
    const rivals = this.G.list.filter((gd) => gd !== pg && gd.members.some((m) => !isPlayerRef(m)));
    const mine = this.G.totalLevels(pg);
    rivals.sort((a, b) => Math.abs(this.G.totalLevels(a) - mine) - Math.abs(this.G.totalLevels(b) - mine));
    const rival = rivals.length ? rivals[r.int(0, Math.min(1, rivals.length - 1))] : null;
    const members = [pg, ...(rival ? [rival] : [])].flatMap((gd) => gd.members.map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a));
    const n = Math.max(2, (pg.members.length + (rival ? rival.members.length : pg.members.length)) / 2);
    const steps = CHARTER_THEMES[theme].kinds.map((k) => this.makeStep(k, members, n));
    const now = this.g.now;
    const side = (gd: Guild): CharterSide => ({ guild: gd.id, tag: gd.tag, step: 0, have: 0, by: {} });
    const c: GuildCharter = { theme, steps, posted: now, ends: now + CHARTER_TIME, state: 'open', sides: [side(pg), ...(rival ? [side(rival)] : [])] };
    this.G.S.charter = c;
    if (!this.sim.isQuiet) {
      this.g.system(`New guild charter for <${pg.tag}>: ${charterName(c)} (3 tasks)${rival ? `, raced by <${rival.tag}> ${rival.name}` : ''}.`);
      const lead = this.sim.byId(pg.leader);
      this.guildSay(pg, lead?.online ? lead : this.mate(pg), CHARTER_LINES.post, { chain: charterName(c), step: stepText(steps[0]) });
      if (rival) this.g.say('', `📜 <${pg.tag}> and <${rival.tag}> race for the same guild charter: ${charterName(c)}. First to seal it wins.`, 'event', pg.color);
    }
    this.g.emit('guild');
    return c;
  }

  private makeStep(kind: CharterKind, members: AgentState[], n: number): CharterStep {
    const r = this.r;
    const need = Math.max(8, Math.min(250, Math.round((RATE[kind] * 2400 * n * 0.5 * r.range(0.8, 1.2)) / 5) * 5));
    const pl = this.g.p.xp;
    if (kind === 'slay') {
      // the zone where most of the racers (and the player) find monsters of their level
      const score = new Array(ZONES.length).fill(0);
      const cls = [...members.map((a) => this.sim.combatLevel(a)), levelForXp(pl.combat ?? 0), levelForXp(pl.combat ?? 0)];
      for (const cl of cls) for (const sp of this.g.world.spawners) if (sp.level <= cl + 1 && sp.level >= cl - 8) score[this.g.world.zoneAt(sp.x, sp.y)] += 1;
      let zone = 1;
      for (let z = 1; z < ZONES.length; z++) if (score[z] > score[zone]) zone = z;
      return { kind, zone, need };
    }
    if (kind === 'craft') return { kind, need };
    const skill = r.weighted(GATHER, (s) => 1 + levelForXp(pl[s] ?? 0) * 2 + members.reduce((t, a) => t + levelForXp(a.xp[s] ?? 0), 0));
    if (kind === 'gather') return { kind, skill, need };
    // deliver: the best material of that skill the player can gather themselves
    const lv = levelForXp(pl[skill] ?? 0);
    const nodes = NODE_DEFS.filter((nd) => nd.skill === skill && nd.level <= Math.max(1, lv) && MAT[nd.yields]);
    const node = nodes.sort((a, b) => b.level - a.level)[0] ?? NODE_DEFS.find((nd) => nd.skill === skill && MAT[nd.yields]);
    return { kind, skill, mat: node?.yields ?? 'log_pine', need: Math.max(8, Math.round(need * 0.6)) };
  }

  /** Close the charter (time out, or everyone racing is done): a rest, then a new one. */
  private close(c: GuildCharter, how: GuildCharter['last']) {
    c.state = 'rest';
    c.last = how;
    c.next = this.g.now + this.r.range(...CHARTER_GAP);
    if (how === 'lapsed' && !this.sim.isQuiet) this.g.system(`The guild charter ${charterName(c)} ran out of time.`);
    this.g.emit('guild');
  }

  // ------------------------------------------------------------------ progress
  /** Hook for every XP gain of a guild member (Guilds.xpBoost, live play only). */
  credit(gd: Guild, ref: string, skill: SkillId) {
    const c = this.cur;
    if (!c || c.state !== 'open') return;
    const sd = c.sides.find((s) => s.guild === gd.id);
    if (!sd || sd.step >= 3) return;
    const st = c.steps[sd.step];
    if (st.kind === 'gather' || st.kind === 'deliver') {
      if (skill !== st.skill) return;
      // the player delivers by hand (from their bags); their gathering counts only for a gather step
      if (st.kind === 'deliver' && isPlayerRef(ref)) return;
    } else if (st.kind === 'craft') {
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
        z = (this.g.delve ? this.g.delve.over.world : this.g.world).zoneAt(a.x, a.y);
      }
      if (z !== st.zone) return;
    }
    this.add(c, sd, ref, 1);
  }

  /** The player's guild's current step wants a delivery the player can make right now. */
  canDeliver(): { mat: string; have: number; want: number } | null {
    const c = this.cur;
    const sd = this.sideOf(this.G.playerGuild);
    if (!c || !sd || sd.step >= 3) return null;
    const st = c.steps[sd.step];
    if (st.kind !== 'deliver' || !st.mat) return null;
    return { mat: st.mat, have: countMat(this.g.p.inv, st.mat), want: st.need - sd.have };
  }
  /** Hand in the wanted material from the bags. Returns how many went in. */
  deliver(): number {
    const d = this.canDeliver();
    const c = this.cur;
    const sd = this.sideOf(this.G.playerGuild);
    if (!d || !c || !sd) return 0;
    const q = Math.min(d.have, d.want);
    if (!(q > 0)) return 0;
    removeMat(this.g.p.inv, d.mat, q);
    this.g.emit('inv');
    this.add(c, sd, refOf(this.g), q);
    return q;
  }

  private add(c: GuildCharter, sd: CharterSide, ref: string, n: number) {
    const gd = this.guildById(sd.guild);
    if (!gd || sd.step >= 3 || !(n > 0)) return;
    const first = !sd.by[ref];
    sd.have += n;
    sd.by[ref] = (sd.by[ref] ?? 0) + n;
    if (first && !isPlayerRef(ref) && sd === c.sides[0] && this.g.now - this.lastPitch > 90 && this.r.chance(0.4)) {
      const a = this.sim.byId(ref);
      if (a?.online) {
        this.lastPitch = this.g.now;
        this.guildSay(gd, a, CHARTER_LINES.pitch, { title: stepTitle(c, sd.step).toLowerCase() });
      }
    }
    if (isMe(this.g, ref) || sd === c.sides[0]) this.g.emit('guild');
    if (sd.have >= c.steps[sd.step].need) this.finishStep(c, sd, gd);
  }

  /** Pay a purse: a cut to the bank, the rest by contribution to members still in the guild. Returns the player's share. */
  private pay(gd: Guild, purse: number, by: Record<string, number>): number {
    const bankCut = Math.round(purse * CHARTER_BANK_CUT);
    gd.bank += bankCut;
    let paid = bankCut;
    let mine = 0;
    const hands = Object.entries(by).filter(([ref, v]) => v > 0 && gd.members.includes(ref));
    const total = hands.reduce((t, [, v]) => t + v, 0);
    for (const [ref, v] of hands) {
      const amt = Math.floor(((purse - bankCut) * v) / Math.max(1, total));
      if (!(amt > 0)) continue;
      if (isMe(this.g, ref)) {
        mine += amt;
        this.g.p.gold += amt;
        this.g.p.stats.goldEarned += amt;
      } else {
        const a = this.sim.byId(ref);
        if (!a) continue;
        a.gold += amt;
      }
      paid += amt;
    }
    if (!hands.length) {
      // nobody left to pay: the whole purse goes to the bank
      gd.bank += purse - bankCut;
      paid = purse;
    }
    this.g.ledger('in', 'charter', paid);
    return mine;
  }

  private finishStep(c: GuildCharter, sd: CharterSide, gd: Guild) {
    const st = c.steps[sd.step];
    const mineSide = sd === c.sides[0];
    const by = sd.by;
    const i = sd.step;
    const purse = stepPurse(st);
    let mine = this.pay(gd, purse, by);
    sd.step++;
    sd.have = 0;
    sd.by = {};
    const quiet = this.sim.isQuiet;
    if (sd.step < 3) {
      if (mineSide) this.guildSay(gd, this.mate(gd), CHARTER_LINES.step, { title: stepTitle(c, i), n: i + 1, next: stepText(c.steps[sd.step]) });
      else {
        const foe = c.sides[0];
        const a = this.mate(gd);
        // chat7: through the chat director's budgets
        if (a && !quiet && this.r.chance(0.6) && this.sim.director.allow(a, Prio.Ambient)) this.g.say(a.name, this.fill(this.r.pick(CHARTER_LINES.rivalStep), { n: i + 1, n2: sd.step + 1, chain: charterName(c), foe: foe.tag }), 'world');
      }
      if (mineSide && mine > 0 && !quiet) this.g.toast(`Charter task done: ${stepTitle(c, i)} +${mine}g`, gd.color);
    } else {
      // sealed
      sd.sealed = this.g.now;
      const firstSeal = !c.winner;
      const race = c.sides.length > 1;
      const seal = Math.round(sealPurse(c) * (firstSeal && race ? 1 + RACE_BONUS : 1));
      mine += this.pay(gd, seal, mineSide ? { ...by, [refOf(this.g)]: (by[refOf(this.g)] ?? 0) + (gd.members.includes(refOf(this.g)) ? 1 : 0) } : by);
      gd.renown += firstSeal && race ? 6 : 4;
      gd.charters = (gd.charters ?? 0) + 1;
      if (firstSeal && race) {
        c.winner = gd.tag;
        gd.chartersWon = (gd.chartersWon ?? 0) + 1;
        const other = c.sides.find((s) => s !== sd)!;
        if (!quiet) {
          this.g.say('', `🏁 <${gd.tag}> ${gd.name} sealed the charter ${charterName(c)} first, ahead of <${other.tag}>. Charter races won: ${gd.chartersWon}.`, 'event', gd.color);
          const a = this.mate(gd);
          if (a && this.sim.director.allow(a, Prio.Rare, true)) this.g.say(a.name, this.fill(this.r.pick(CHARTER_LINES.won), { chain: charterName(c), foe: other.tag }), 'world');
        }
        if (!mineSide) {
          const pg = this.guildById(c.sides[0].guild);
          if (pg) this.guildSay(pg, this.mate(pg), CHARTER_LINES.lost, { chain: charterName(c), foe: gd.tag });
        }
        const lead = this.sim.byId(gd.leader);
        if (lead) this.sim.recordDeed(lead, `Led <${gd.tag}> to seal the charter ${charterName(c)} first.`);
      } else if (!quiet && mineSide) this.g.say('', `📜 <${gd.tag}> ${gd.name} sealed the charter ${charterName(c)}.`, 'event', gd.color);
      if (mineSide) {
        this.guildSay(gd, this.mate(gd), CHARTER_LINES.sealed, { chain: charterName(c) });
        if (mine > 0 && !quiet) this.g.toast(`Charter sealed: ${charterName(c)} +${mine}g`, gd.color);
        // the player's side is done: the race (and the charter) ends
        // (a rival that sealed first and then dissolved still won the race: c.winner remembers it)
        this.close(c, c.winner === gd.tag ? 'won' : c.winner ? 'lost' : 'sealed');
      }
    }
    if (mine > 0) this.g.emit('gold');
    this.g.emit('guild');
  }

  /** Offline: online members of each racing guild chip away at their current step at their usual pace. */
  coarse(dt: number) {
    const c = this.cur;
    if (!c || c.state !== 'open') return;
    const span = Math.max(0, Math.min(dt, c.ends - this.g.now + dt));
    for (const sd of [...c.sides]) {
      const gd = this.guildById(sd.guild);
      if (!gd) continue;
      const on = gd.members.map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
      if (!on.length) continue;
      let left = span;
      // progress carries over from one step to the next
      while (left > 0 && c.state === 'open' && sd.step < 3) {
        const st = c.steps[sd.step];
        const rate = RATE[st.kind] * on.length * this.r.range(0.6, 1.3);
        const want = st.need - sd.have;
        const t = Math.min(left, want / rate);
        let n = Math.round(rate * t);
        left -= t;
        if (!(n > 0)) break;
        while (n > 0 && sd.step < 3 && c.state === 'open') {
          const k = Math.min(n, Math.max(1, Math.ceil(n / on.length)), c.steps[sd.step].need - sd.have);
          const step = sd.step;
          this.add(c, sd, this.r.pick(on).id, k);
          n -= k;
          if (sd.step !== step) break;
        }
      }
    }
  }

  // ------------------------------------------------------------------ chat
  private fill(t: string, vars: Record<string, string | number>) {
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    return t;
  }
  private guildSay(gd: Guild, from: AgentState | null, lines: string[], vars: Record<string, string | number>) {
    if (!from || this.sim.isQuiet || !gd.members.includes(refOf(this.g))) return;
    this.g.say(from.name, this.fill((this.r.pick(lines), this.sim.chatter.own(lines)), { tag: gd.tag, ...vars }), 'guild', gd.color);
  }
  private mate(gd: Guild): AgentState | null {
    const on = gd.members.filter((m) => !isPlayerRef(m)).map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
    return on.length ? this.r.pick(on) : null;
  }
}
