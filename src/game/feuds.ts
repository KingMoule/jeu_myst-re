import type { RNG } from '../core/rng';
import { FEUD_LINES } from '../data/guilds';
import { GRUDGE, adjustBond } from './bonds';
import type { Game } from './game';
import type { ContestPts, Guild, Guilds, GuildsSave } from './guilds';
import type { Sim } from './sim';
import type { AgentState } from './state';

/**
 * Bonds 3.0 — guild feuds. When members of two guilds hold real grudges against each other, the bad blood can
 * escalate into a feud: a limited-time rivalry between the two guilds, scored from every member's real deeds
 * (hunting, gathering, crafting — the same level-relative points as the weekly contest). Taking the lead brings
 * banter in world chat; at the end a winner is announced (chat + Chronicle) and earns renown and a feud banner.
 * The player's guild can be drawn in: the player's own deeds score for it. No gold moves.
 */

/** Feud length (world seconds). */
export const FEUD_LEN = 2 * 3600;
/** Calm between two feuds (world seconds). */
export const FEUD_GAP = 4 * 3600;
/** Summed grudge (|affinity| of cold bonds across the two guilds) needed before a feud can break out. */
export const FEUD_HEAT = 30;
/** A margin under this share of the winner's score is a draw. */
const DRAW_MARGIN = 0.02;
const HISTORY_CAP = 6;
const GUILD_CHAT_COLOR_FEUD = '#ff9f7a';

export interface GuildFeud {
  /** Guild ids. */
  a: string;
  b: string;
  tagA: string;
  tagB: string;
  start: number;
  ends: number;
  pts: Record<string, ContestPts>;
  /** The two members whose grudge sparked it (agent ids) and their names. */
  sparkA: string;
  sparkB: string;
  spark: string;
  /** Guild id currently ahead (for lead-change banter). */
  lead?: string;
}
export interface FeudResult {
  t: number;
  tagA: string;
  nameA: string;
  colorA: string;
  tagB: string;
  nameB: string;
  colorB: string;
  ptsA: number;
  ptsB: number;
  /** 'a', 'b' or '' for a draw. */
  winner: 'a' | 'b' | '';
}

const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const total = (p: ContestPts | undefined) => (p ? p[0] + p[1] + p[2] : 0);

export class Feuds {
  private lastBanter = -1e9;

  constructor(
    private g: Game,
    private sim: Sim,
    private guilds: Guilds,
    private rng: () => RNG,
  ) {}

  get r() {
    return this.rng();
  }
  private get S(): GuildsSave {
    return this.guilds.S;
  }

  /** The running feud, repaired or dropped if damaged. */
  get cur(): GuildFeud | null {
    const f = this.S.feud;
    if (!f) return null;
    const ok =
      typeof f === 'object' &&
      typeof f.a === 'string' &&
      typeof f.b === 'string' &&
      f.a !== f.b &&
      fin(f.start) &&
      fin(f.ends) &&
      f.pts &&
      typeof f.pts === 'object' &&
      this.byId(f.a) &&
      this.byId(f.b);
    if (!ok) {
      this.S.feud = undefined;
      return null;
    }
    // a feud can never outlast its length (clock trouble, hand edits)
    f.ends = Math.min(f.ends, f.start + FEUD_LEN);
    for (const id of [f.a, f.b]) {
      const p = f.pts[id];
      if (!Array.isArray(p) || p.length !== 3 || !p.every((x) => fin(x) && x >= 0)) f.pts[id] = [0, 0, 0];
    }
    for (const k of Object.keys(f.pts)) if (k !== f.a && k !== f.b) delete f.pts[k];
    if (typeof f.spark !== 'string') f.spark = '';
    return f;
  }
  get history(): FeudResult[] {
    const S = this.S;
    if (!Array.isArray(S.feuds)) S.feuds = [];
    S.feuds = S.feuds.filter((x) => x && typeof x === 'object' && fin(x.t) && fin(x.ptsA) && fin(x.ptsB) && typeof x.tagA === 'string' && typeof x.tagB === 'string');
    return S.feuds;
  }
  private byId(id: string): Guild | undefined {
    return this.guilds.list.find((gd) => gd.id === id);
  }
  /** Is this guild feuding right now? */
  feudOf(gd: Guild | null): GuildFeud | null {
    const f = gd ? this.cur : null;
    return f && (f.a === gd!.id || f.b === gd!.id) ? f : null;
  }
  /** Scoreboard of the running feud. */
  score(): { a: Guild; b: Guild; pa: ContestPts; pb: ContestPts; left: number } | null {
    const f = this.cur;
    if (!f) return null;
    return { a: this.byId(f.a)!, b: this.byId(f.b)!, pa: f.pts[f.a], pb: f.pts[f.b], left: Math.max(0, f.ends - this.g.now) };
  }

  /** The hottest cross-guild grudge pair: guilds, heat and the coldest pair of members. */
  hottest(): { ga: Guild; gb: Guild; heat: number; x: AgentState; y: AgentState } | null {
    const heat = new Map<string, { heat: number; x: AgentState; y: AgentState; worst: number }>();
    for (const ga of this.guilds.list) {
      for (const m of ga.members) {
        const x = m === 'player' ? undefined : this.sim.byId(m);
        if (!x?.bonds) continue;
        for (const [ref, v] of Object.entries(x.bonds)) {
          if (!(v <= GRUDGE) || ref === 'player') continue;
          const gb = this.guilds.guildOf(ref);
          const y = this.sim.byId(ref);
          if (!gb || gb === ga || !y) continue;
          const key = ga.id < gb.id ? `${ga.id}|${gb.id}` : `${gb.id}|${ga.id}`;
          const e = heat.get(key) ?? { heat: 0, x, y, worst: 0 };
          e.heat += -v;
          if (v < e.worst) Object.assign(e, { worst: v, x, y });
          heat.set(key, e);
        }
      }
    }
    let best: { ga: Guild; gb: Guild; heat: number; x: AgentState; y: AgentState } | null = null;
    for (const e of heat.values()) {
      if (best && e.heat <= best.heat) continue;
      const ga = this.guilds.guildOf(e.x.id);
      const gb = this.guilds.guildOf(e.y.id);
      if (ga && gb) best = { ga, gb, heat: e.heat, x: e.x, y: e.y };
    }
    return best;
  }

  /** Guild life tick (live every ~20s, offline per catch-up step). */
  tick(dt: number) {
    const now = this.g.now;
    const f = this.cur;
    if (f) {
      if (now >= f.ends) this.resolve(f);
      return;
    }
    if (fin(this.S.feudNext) && now < (this.S.feudNext as number)) return;
    if (this.guilds.list.length < 2) return;
    if (!this.r.chance(1 - Math.exp(-dt / 1800))) return;
    const h = this.hottest();
    if (h && h.heat >= FEUD_HEAT) this.start(h.ga, h.gb, h.x, h.y);
  }

  /** Two guilds go to (friendly) war. Exposed for tests. */
  start(ga: Guild, gb: Guild, x: AgentState, y: AgentState): GuildFeud {
    const g = this.g;
    const now = g.now;
    const f: GuildFeud = { a: ga.id, b: gb.id, tagA: ga.tag, tagB: gb.tag, start: now, ends: now + FEUD_LEN, pts: { [ga.id]: [0, 0, 0], [gb.id]: [0, 0, 0] }, sparkA: x.id, sparkB: y.id, spark: `${x.name} and ${y.name}` };
    this.S.feud = f;
    this.sim.recordDeed(x, `Sparked a feud between <${ga.tag}> and <${gb.tag}>.`);
    this.sim.recordDeed(y, `Answered <${ga.tag}>'s feud for <${gb.tag}>.`);
    if (!this.sim.isQuiet) {
      g.say('', `⚔ A guild feud erupts: <${ga.tag}> ${ga.name} vs <${gb.tag}> ${gb.name}, sparked by the grudge between ${x.name} and ${y.name}. ${FEUD_LEN / 3600} hours: every kill, harvest and craft counts.`, 'event', GUILD_CHAT_COLOR_FEUD);
      if (x.online) this.say(x, FEUD_LINES.declare, { tag: `<${ga.tag}>`, foe: gb.tag, who: y.name }, [1, 3]);
      const mine = this.guilds.playerGuild;
      if (mine === ga || mine === gb) {
        const foe = mine === ga ? gb : ga;
        g.system(`Your guild is in a feud with <${foe.tag}> ${foe.name} for ${FEUD_LEN / 3600} hours. Your hunting, gathering and crafting score for <${mine.tag}>.`, GUILD_CHAT_COLOR_FEUD);
        this.guildSay(mine, FEUD_LINES.rally, { foe: foe.tag });
      }
    }
    g.emit('guild');
    return f;
  }

  /** Points earned by a member of `gd` (hooked into Guilds.xpBoost: every real XP gain). */
  credit(gd: Guild, kind: 0 | 1 | 2, pts: number) {
    const f = this.S.feud;
    if (!f || (f.a !== gd.id && f.b !== gd.id) || !(pts > 0) || this.g.now >= f.ends) return;
    const p = f.pts[gd.id];
    if (!Array.isArray(p)) return;
    p[kind] += pts;
    const ta = total(f.pts[f.a]);
    const tb = total(f.pts[f.b]);
    const lead = ta > tb ? f.a : tb > ta ? f.b : f.lead;
    if (lead === f.lead) return;
    const first = f.lead === undefined;
    f.lead = lead;
    // a real lead change (not the first points of the feud) draws a jab from the new leaders
    if (first || this.sim.isQuiet || Math.min(ta, tb) < 5 || this.g.now - this.lastBanter < 90) return;
    const gl = this.byId(lead!);
    const foe = this.byId(lead === f.a ? f.b : f.a);
    const who = gl && this.onlineMember(gl);
    if (!gl || !foe || !who) return;
    this.lastBanter = this.g.now;
    this.say(who, FEUD_LINES.lead, { tag: `<${gl.tag}>`, foe: foe.tag }, [1, 4]);
  }

  private resolve(f: GuildFeud) {
    const g = this.g;
    const S = this.S;
    S.feud = undefined;
    S.feudNext = g.now + FEUD_GAP * this.r.range(0.8, 1.3);
    const ga = this.byId(f.a)!;
    const gb = this.byId(f.b)!;
    const pa = total(f.pts[f.a]);
    const pb = total(f.pts[f.b]);
    const draw = Math.abs(pa - pb) <= Math.max(pa, pb) * DRAW_MARGIN;
    const winner: FeudResult['winner'] = draw ? '' : pa > pb ? 'a' : 'b';
    const res: FeudResult = { t: Math.round(g.now), tagA: ga.tag, nameA: ga.name, colorA: ga.color, tagB: gb.tag, nameB: gb.name, colorB: gb.color, ptsA: Math.round(pa), ptsB: Math.round(pb), winner };
    const hist = this.history;
    hist.push(res);
    if (hist.length > HISTORY_CAP) hist.splice(0, hist.length - HISTORY_CAP);
    const [w, l] = winner === 'b' ? [gb, ga] : [ga, gb];
    const x = this.sim.byId(f.sparkA);
    const y = this.sim.byId(f.sparkB);
    if (!draw) {
      w.renown += 3;
      w.feudsWon = (w.feudsWon ?? 0) + 1;
      // the sparks: the loser's grudge digs in a little, the winner can afford to be gracious
      const [sw, sl] = w === ga ? [x, y] : [y, x];
      if (sw && sl) {
        adjustBond(sl, sw.id, -3);
        adjustBond(sw, sl.id, 4);
      }
    } else if (x && y) {
      // dead even: honour is satisfied, the grudge cools
      adjustBond(x, y.id, 8);
      adjustBond(y, x.id, 8);
    }
    const score = `${Math.round(Math.max(pa, pb)).toLocaleString()} to ${Math.round(Math.min(pa, pb)).toLocaleString()}`;
    for (const gd of [ga, gb]) {
      const lead = this.sim.byId(gd.leader);
      if (lead) this.sim.recordDeed(lead, draw ? `Led <${gd.tag}> to a drawn feud.` : gd === w ? `Led <${gd.tag}> to victory in a feud with <${l.tag}>.` : `Led <${gd.tag}> in a lost feud with <${w.tag}>.`);
    }
    if (!this.sim.isQuiet) {
      g.say('', draw ? `🏳 The feud between <${ga.tag}> and <${gb.tag}> ends dead even, ${score}.` : `🏳 Feud over: <${w.tag}> ${w.name} beat <${l.tag}> ${l.name}, ${score}. Feud banners: ${w.feudsWon}.`, 'event', GUILD_CHAT_COLOR_FEUD);
      const ww = this.onlineMember(w);
      const lw = this.onlineMember(l);
      if (draw) {
        if (ww) this.say(ww, FEUD_LINES.draw, { foe: l.tag }, [2, 5]);
      } else {
        if (ww) this.say(ww, FEUD_LINES.win, { tag: `<${w.tag}>`, foe: l.tag }, [2, 5]);
        if (lw && this.r.chance(0.7)) this.say(lw, FEUD_LINES.lose, { foe: w.tag }, [6, 10]);
      }
      const mine = this.guilds.playerGuild;
      if (mine === ga || mine === gb) {
        const won = !draw && mine === w;
        g.system(draw ? `Your guild's feud ended in a draw, ${score}.` : won ? `Your guild won the feud, ${score}!` : `Your guild lost the feud, ${score}.`, GUILD_CHAT_COLOR_FEUD);
      }
    }
    g.emit('guild');
  }

  /** A guild dissolved: its feud is called off. */
  onDissolve(gd: Guild) {
    const f = this.S.feud;
    if (f && (f.a === gd.id || f.b === gd.id)) {
      this.S.feud = undefined;
      this.S.feudNext = this.g.now + FEUD_GAP;
    }
  }

  private onlineMember(gd: Guild): AgentState | null {
    const on = gd.members.filter((m) => m !== 'player').map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
    return on.length ? this.r.pick(on) : null;
  }
  private fill(t: string, vars: Record<string, string | number>) {
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    return t;
  }
  private say(from: AgentState, lines: string[], vars: Record<string, string | number>, delay: [number, number]) {
    if (this.sim.isQuiet || !from.online) return;
    this.sim.queueLine(from.name, this.fill(this.r.pick(lines), vars), this.r.range(delay[0], delay[1]), 'world');
  }
  private guildSay(gd: Guild, lines: string[], vars: Record<string, string | number>) {
    const from = this.onlineMember(gd);
    if (!from || this.sim.isQuiet) return;
    this.g.say(from.name, this.fill(this.r.pick(lines), { tag: gd.tag, ...vars }), 'guild', gd.color);
  }
}

