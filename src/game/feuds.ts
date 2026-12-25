import type { RNG } from '../core/rng';
import { FEUD_LINES } from '../data/guilds';
import { GRUDGE, adjustBond } from './bonds';
import { isMe, isPlayerRef } from './actor';
import type { Game } from './game';
import type { ContestPts, Guild, Guilds, GuildsSave } from './guilds';
import type { Sim } from './sim';
import type { AgentState } from './state';

/**
 * Bonds 3.0 — guild feuds. When members of two guilds hold real grudges against each other, the bad blood can
 * escalate into a feud: a limited-time rivalry between the two guilds, scored from every member's real deeds
 * (hunting, gathering, crafting — the same level-relative points as the weekly contest). Taking the lead brings
 * banter in world chat; at the end a winner is announced (chat + Chronicle) and earns renown and a feud banner.
 * The player's guild can be drawn in: the player's own deeds score for it.
 *
 * Bonds 4.0 — wagers and truces. Guilds with gold in the bank stake part of it on the feud (escrowed in the feud:
 * a transfer between banks). The winner takes the pot minus a small house cut (a sink, ledger `feud wager`); a draw
 * refunds both. A player-led guild is challenged instead and the leader accepts (or ignores) the wager in the Guild
 * panel. Rivalries burn out: after a lost wager the loser may sue for peace, and a pair that keeps feuding signs a
 * truce on its third bout — no feuds between them for a day, and the members' grudges cool.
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
/** Share of the poorer bank each side stakes, the cap, and the smallest wager worth making. */
export const WAGER_SHARE = 0.2;
export const WAGER_MAX = 2500;
export const WAGER_MIN = 40;
/** The house cut on a won pot (leaves the realm). */
export const WAGER_TAX = 0.05;
/** A player-led guild can accept the challenge during the first half of the feud. */
export const WAGER_WINDOW = FEUD_LEN / 2;
/** Truce length (world seconds) and how many feuds a pair fights (in the recent record) before it burns out. */
export const TRUCE_LEN = 24 * 3600;
export const TRUCE_AFTER = 3;
/** Chance the loser of a wager sues for peace. */
const TRUCE_ON_LOSS = 0.5;
const TRUCE_CAP = 8;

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
  /** Bonds 4.0: gold each side has in escrow (optional). */
  stake?: number;
  /** A wager offered to the player-led guild, not yet accepted (gold a side). */
  offer?: number;
}
/** A pair of guilds that won't feud until `until`. */
export interface GuildTruce {
  a: string;
  b: string;
  tagA: string;
  tagB: string;
  until: number;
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
  /** Bonds 4.0: the pot that was at stake (both sides), and whether the feud ended in a truce. */
  pot?: number;
  truce?: boolean;
}

const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const total = (p: ContestPts | undefined) => (p ? p[0] + p[1] + p[2] : 0);

export class Feuds {
  private lastBanter = -1e9;
  private drawRefund = false;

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
      // a damaged feud is dropped; any escrow goes back to a bank that still exists, or leaves the realm
      const st = f && typeof f === 'object' && fin(f.stake) && (f.stake as number) > 0 ? (f.stake as number) : 0;
      if (st) {
        const back = [f.a, f.b].map((id) => (typeof id === 'string' ? this.byId(id) : undefined)).filter((x): x is Guild => !!x);
        for (const gd of back) gd.bank += st;
        if (back.length < 2) this.g.ledger('out', 'guild', st * (2 - back.length));
      }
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
    for (const k of ['stake', 'offer'] as const) if (f[k] !== undefined && !(fin(f[k]) && (f[k] as number) > 0)) f[k] = undefined;
    if (f.stake) f.stake = Math.round(f.stake);
    if (f.offer) f.offer = Math.round(f.offer);
    return f;
  }
  get history(): FeudResult[] {
    const S = this.S;
    if (!Array.isArray(S.feuds)) S.feuds = [];
    S.feuds = S.feuds.filter((x) => x && typeof x === 'object' && fin(x.t) && fin(x.ptsA) && fin(x.ptsB) && typeof x.tagA === 'string' && typeof x.tagB === 'string');
    for (const x of S.feuds) if (x.pot !== undefined && !(fin(x.pot) && x.pot >= 0)) x.pot = undefined;
    return S.feuds;
  }
  /** Truces in force (expired or damaged ones dropped). */
  get truces(): GuildTruce[] {
    const S = this.S;
    if (!Array.isArray(S.truces)) S.truces = [];
    const now = this.g.now;
    S.truces = S.truces.filter((t) => t && typeof t === 'object' && typeof t.a === 'string' && typeof t.b === 'string' && fin(t.until) && t.until > now && t.until <= now + TRUCE_LEN + 1 && this.byId(t.a) && this.byId(t.b));
    for (const t of S.truces) {
      if (typeof t.tagA !== 'string') t.tagA = this.byId(t.a)!.tag;
      if (typeof t.tagB !== 'string') t.tagB = this.byId(t.b)!.tag;
    }
    return S.truces;
  }
  /** Are these two guilds under a truce? */
  truceOf(a: string, b: string): GuildTruce | undefined {
    return this.truces.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
  }
  /** Gold held in the running feud's escrow (counted in the money supply). */
  get escrow(): number {
    const f = this.S.feud;
    return f && fin(f.stake) && (f.stake as number) > 0 ? (f.stake as number) * 2 : 0;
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
        const x = isPlayerRef(m) ? undefined : this.sim.byId(m);
        if (!x?.bonds) continue;
        for (const [ref, v] of Object.entries(x.bonds)) {
          if (!(v <= GRUDGE) || isPlayerRef(ref)) continue;
          const gb = this.guilds.guildOf(ref);
          const y = this.sim.byId(ref);
          if (!gb || gb === ga || !y) continue;
          if (this.truceOf(ga.id, gb.id)) continue;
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
      if (f.offer && !f.stake) this.offerLeft(f);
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
    // Bonds 4.0: the banks go on the line (the poorer bank sets the stake)
    const want = Math.min(WAGER_MAX, Math.floor(Math.min(ga.bank, gb.bank) * WAGER_SHARE));
    // (a player's bank is never staked for them; two players' guilds have no wager: one's yes is not the other's)
    const led = Number(isPlayerRef(ga.leader)) + Number(isPlayerRef(gb.leader));
    if (want >= WAGER_MIN) {
      if (led === 1) f.offer = want;
      else if (!led) this.escrowIn(f, ga, gb, want);
    }
    this.sim.recordDeed(x, `Sparked a feud between <${ga.tag}> and <${gb.tag}>.`);
    this.sim.recordDeed(y, `Answered <${ga.tag}>'s feud for <${gb.tag}>.`);
    if (!this.sim.isQuiet) {
      g.say('', `⚔ A guild feud erupts: <${ga.tag}> ${ga.name} vs <${gb.tag}> ${gb.name}, sparked by the grudge between ${x.name} and ${y.name}. ${FEUD_LEN / 3600} hours: every kill, harvest and craft counts.`, 'event', GUILD_CHAT_COLOR_FEUD);
      if (x.online) this.say(x, FEUD_LINES.declare, { tag: `<${ga.tag}>`, foe: gb.tag, who: y.name }, [1, 3]);
      for (const mine of [ga, gb]) {
        if (!g.roster.some((pa) => mine.members.includes(pa.ref))) continue;
        const foe = mine === ga ? gb : ga;
        const tell = (text: string) => this.guilds.told(mine, () => g.system(text, GUILD_CHAT_COLOR_FEUD));
        tell(`Your guild is in a feud with <${foe.tag}> ${foe.name} for ${FEUD_LEN / 3600} hours. Your hunting, gathering and crafting score for <${mine.tag}>.`);
        this.guildSay(mine, FEUD_LINES.rally, { foe: foe.tag });
        if (f.offer && isPlayerRef(mine.leader)) tell(`<${foe.tag}> challenges your guild to a wager: ${f.offer.toLocaleString()}g a side from the guild banks, winner takes the pot. Accept it in the Guild panel within ${WAGER_WINDOW / 3600} hour.`);
        else if (f.stake) tell(`Your guild bank put ${f.stake.toLocaleString()}g on the feud. Win it and the pot comes home.`);
      }
      if (f.stake) this.announceWager(f, ga, gb);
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

  /** Move `amt` from each bank into the feud's escrow (a transfer: no ledger entry). */
  private escrowIn(f: GuildFeud, ga: Guild, gb: Guild, amt: number) {
    ga.bank -= amt;
    gb.bank -= amt;
    f.stake = amt;
    f.offer = undefined;
  }
  private announceWager(f: GuildFeud, ga: Guild, gb: Guild) {
    if (this.sim.isQuiet || !f.stake) return;
    const pot = f.stake * 2;
    this.g.say('', `💰 <${ga.tag}> and <${gb.tag}> each stake ${f.stake.toLocaleString()}g from their banks on the feud. Winner takes the ${pot.toLocaleString()}g pot.`, 'event', GUILD_CHAT_COLOR_FEUD);
    const side = this.r.chance(0.5) ? [ga, gb] : [gb, ga];
    const who = this.onlineMember(side[0]);
    if (who) this.say(who, FEUD_LINES.wager, { tag: `<${side[0].tag}>`, foe: side[1].tag, gold: f.stake.toLocaleString(), pot: pot.toLocaleString() }, [3, 8]);
  }
  /** The player's guild wager offer still open, if any (the player must lead the guild). */
  wagerOffer(): { gold: number; foe: Guild; left: number } | null {
    const f = this.cur;
    const mine = this.guilds.playerGuild;
    if (!f || !f.offer || f.stake || !mine || !isMe(this.g, mine.leader) || (mine.id !== f.a && mine.id !== f.b)) return null;
    const left = f.start + WAGER_WINDOW - this.g.now;
    if (left <= 0) return null;
    return { gold: f.offer, foe: this.byId(mine.id === f.a ? f.b : f.a)!, left };
  }
  /**
   * The challenge was made to a player-led guild, but the player no longer leads either side (left the guild, handed
   * it over): the new adventurer leader takes the wager like any guild would (still within the window), else it lapses.
   */
  private offerLeft(f: GuildFeud) {
    const ga = this.byId(f.a);
    const gb = this.byId(f.b);
    if ((ga && isPlayerRef(ga.leader)) || (gb && isPlayerRef(gb.leader))) return;
    const amt = ga && gb ? Math.min(f.offer ?? 0, Math.floor(Math.min(ga.bank, gb.bank))) : 0;
    if (ga && gb && this.g.now < f.start + WAGER_WINDOW && amt >= WAGER_MIN) {
      this.escrowIn(f, ga, gb, amt);
      this.announceWager(f, ga, gb);
    } else f.offer = undefined;
  }
  /** The player (as guild leader) accepts the wager. Returns an error, or null. */
  acceptWager(): string | null {
    const o = this.wagerOffer();
    const f = this.cur;
    const mine = this.guilds.playerGuild;
    if (!o || !f || !mine) return 'No wager to accept.';
    if (mine.bank < o.gold) return `The guild bank needs ${o.gold.toLocaleString()}g.`;
    // the challenger may have spent its bank since: the stake shrinks to what both can still cover
    const amt = Math.min(o.gold, Math.floor(o.foe.bank));
    if (amt < WAGER_MIN) {
      f.offer = undefined;
      return `<${o.foe.tag}> can no longer cover the wager.`;
    }
    const [ga, gb] = f.a === mine.id ? [mine, o.foe] : [o.foe, mine];
    this.escrowIn(f, ga, gb, amt);
    this.g.system(`Wager accepted: ${amt.toLocaleString()}g a side. The ${(amt * 2).toLocaleString()}g pot goes to the feud's winner.`, GUILD_CHAT_COLOR_FEUD);
    this.announceWager(f, ga, gb);
    this.g.emit('guild');
    return null;
  }
  /** Pay out the escrow: winner takes the pot minus the house cut; a draw refunds both. Returns the paid pot. */
  private settle(f: GuildFeud, ga: Guild, gb: Guild, winner: Guild | null): number {
    const st = fin(f.stake) && (f.stake as number) > 0 ? (f.stake as number) : 0;
    f.stake = undefined;
    f.offer = undefined;
    if (!st) return 0;
    if (!winner) {
      ga.bank += st;
      gb.bank += st;
      this.drawRefund = true;
      return 0;
    }
    const pot = st * 2;
    const tax = Math.round(pot * WAGER_TAX);
    winner.bank += pot - tax;
    if (tax > 0) this.g.ledger('out', 'feud wager', tax);
    return pot;
  }
  /** Feuds the pair fought in the recent record (by tag) since their last truce. */
  private bouts(ta: string, tb: string): number {
    let n = 0;
    for (const h of [...this.history].reverse()) {
      if (!((h.tagA === ta && h.tagB === tb) || (h.tagA === tb && h.tagB === ta))) continue;
      if (h.truce) break;
      n++;
    }
    return n;
  }
  /** Two guilds lay down their arms for a day; the members' grudges cool. */
  private makeTruce(ga: Guild, gb: Guild, asker: Guild) {
    const until = this.g.now + TRUCE_LEN;
    const old = this.truceOf(ga.id, gb.id);
    const T = this.S.truces!;
    if (old) old.until = until;
    else T.push({ a: ga.id, b: gb.id, tagA: ga.tag, tagB: gb.tag, until });
    if (T.length > TRUCE_CAP) T.splice(0, T.length - TRUCE_CAP);
    for (const [x, y] of [
      [ga, gb],
      [gb, ga],
    ]) {
      for (const m of x.members) {
        const a = isPlayerRef(m) ? undefined : this.sim.byId(m);
        if (!a?.bonds) continue;
        for (const ref of y.members) if (!isPlayerRef(ref) && (a.bonds[ref] ?? 0) < 0) adjustBond(a, ref, 6);
      }
    }
    const other = asker === ga ? gb : ga;
    const lead = this.sim.byId(asker.leader);
    if (lead) this.sim.recordDeed(lead, `Sued for peace with <${other.tag}>.`);
    if (this.sim.isQuiet) return;
    this.g.say('', `🕊 Truce: <${asker.tag}> ${asker.name} and <${other.tag}> ${other.name} lay down their banners. No feuds between them for a day.`, 'event', GUILD_CHAT_COLOR_FEUD);
    const a = this.onlineMember(asker);
    const b = this.onlineMember(other);
    if (a) this.say(a, FEUD_LINES.truce, { foe: other.tag }, [8, 14]);
    if (b && this.r.chance(0.6)) this.say(b, FEUD_LINES.truceReply, { foe: asker.tag }, [16, 24]);
    for (const mine of [ga, gb]) this.guilds.told(mine, () => this.g.system(`Your guild is under a truce with <${(mine === ga ? gb : ga).tag}> for a day.`, GUILD_CHAT_COLOR_FEUD));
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
    this.drawRefund = false;
    const pot = this.settle(f, ga, gb, draw ? null : winner === 'b' ? gb : ga);
    if (pot) res.pot = pot;
    const bouts = this.bouts(ga.tag, gb.tag) + 1;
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
    if (pot) {
      const lead = this.sim.byId(w.leader);
      if (lead) this.sim.recordDeed(lead, `Won a ${pot.toLocaleString()}g feud wager from <${l.tag}>.`);
    }
    if (!this.sim.isQuiet) {
      g.say('', draw ? `🏳 The feud between <${ga.tag}> and <${gb.tag}> ends dead even, ${score}.${this.drawRefund ? ' Both wagers are returned.' : ''}` : `🏳 Feud over: <${w.tag}> ${w.name} beat <${l.tag}> ${l.name}, ${score}. Feud banners: ${w.feudsWon}.${pot ? ` The ${pot.toLocaleString()}g pot goes to <${w.tag}>'s bank.` : ''}`, 'event', GUILD_CHAT_COLOR_FEUD);
      const ww = this.onlineMember(w);
      const lw = this.onlineMember(l);
      if (draw) {
        if (ww) this.say(ww, FEUD_LINES.draw, { foe: l.tag }, [2, 5]);
      } else {
        if (ww) this.say(ww, pot ? FEUD_LINES.pot : FEUD_LINES.win, { tag: `<${w.tag}>`, foe: l.tag, pot: pot.toLocaleString() }, [2, 5]);
        if (lw && this.r.chance(0.7)) this.say(lw, FEUD_LINES.lose, { foe: w.tag }, [6, 10]);
      }
      for (const mine of [ga, gb]) {
        const won = !draw && mine === w;
        this.guilds.told(mine, () => g.system((draw ? `Your guild's feud ended in a draw, ${score}.` : won ? `Your guild won the feud, ${score}!` : `Your guild lost the feud, ${score}.`) + (pot ? (won ? ` The ${pot.toLocaleString()}g pot (less a ${Math.round(WAGER_TAX * 100)}% cut) goes to the guild bank.` : ` The ${pot.toLocaleString()}g wager is lost.`) : ''), GUILD_CHAT_COLOR_FEUD));
      }
    }
    // rivalries burn out: a lost wager may bring the loser to the table; the third bout in a row ends in a truce
    if (bouts >= TRUCE_AFTER || (pot && this.r.chance(TRUCE_ON_LOSS))) {
      res.truce = true;
      this.makeTruce(ga, gb, draw ? (this.r.chance(0.5) ? ga : gb) : l);
    }
    g.emit('guild');
  }

  /** A guild dissolved: its feud is called off. */
  onDissolve(gd: Guild) {
    const f = this.S.feud;
    if (f && (f.a === gd.id || f.b === gd.id)) {
      // the survivor wins the wager by forfeit (no house cut); the dissolved guild's stake goes with it
      const other = this.byId(f.a === gd.id ? f.b : f.a);
      const st = fin(f.stake) && (f.stake as number) > 0 ? (f.stake as number) : 0;
      if (st && other) other.bank += st * 2;
      else if (st) this.g.ledger('out', 'guild', st * 2);
      this.S.feud = undefined;
      this.S.feudNext = this.g.now + FEUD_GAP;
    }
  }

  private onlineMember(gd: Guild): AgentState | null {
    const on = gd.members.filter((m) => !isPlayerRef(m)).map((m) => this.sim.byId(m)).filter((a): a is AgentState => !!a && a.online);
    return on.length ? this.r.pick(on) : null;
  }
  private fill(t: string, vars: Record<string, string | number>) {
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    return t;
  }
  private say(from: AgentState, lines: string[], vars: Record<string, string | number>, delay: [number, number]) {
    if (this.sim.isQuiet || !from.online) return;
    this.sim.queueLine(from.name, this.fill((this.r.pick(lines), this.sim.chatter.own(lines)), vars), this.r.range(delay[0], delay[1]), 'world');
  }
  private guildSay(gd: Guild, lines: string[], vars: Record<string, string | number>) {
    const from = this.onlineMember(gd);
    if (!from || this.sim.isQuiet) return;
    const text = this.fill((this.r.pick(lines), this.sim.chatter.own(lines)), { tag: gd.tag, ...vars });
    this.guilds.told(gd, () => this.g.say(from.name, text, 'guild', gd.color));
  }
}

