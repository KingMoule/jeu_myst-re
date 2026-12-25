import { riddleStory } from './notices';
import { RNG } from '../core/rng';
import { fmtGold } from '../core/util';
import { MAT, MATERIALS } from '../data/items';
import { actorOf, charOf, isPlayerRef } from './actor';
import type { Game } from './game';
import type { GameState } from './state';
import { ensureHistory, matName, moneySupply, priceAt } from './history';
import { WORLD_BOSS } from '../data/worldbosses';
import { ZONES } from '../data/monsters';
import { merchantStories } from './merchants';
import { granaryCounts, granaryStories } from './granary';
import { gatheringStories } from './gatherings';
import { caravanStories } from './caravans';
import { placeStories } from './places';
import { seasonWorkStories } from './seasonwork';

/**
 * The Realm Chronicle: a small news feed printed every "realm day" from real tracked data
 * (agent counters, deeds, trades, contracts and economy snapshots). Nothing here is invented.
 */

/** World seconds between two regular issues (a "realm day"). */
export const ISSUE_EVERY = 2 * 3600;
export const ISSUE_CAP = 10;

export interface ChronicleIssue {
  no: number;
  /** World time printed, and start of the period covered. */
  t: number;
  from: number;
  headline: string;
  stories: string[];
  /** Printed on return from an absence. */
  away?: boolean;
}

interface Baseline {
  t: number;
  kills: Record<string, number>;
  deaths: Record<string, number>;
  gold: Record<string, number>;
  contracts: number;
  pKills: number;
  pDeaths: number;
  pElite: number;
  pGold: number;
  supply: number;
  /** Granary counters (optional: older baselines had none). */
  gran?: { filled: number; posted: number };
}

export interface BigTrade {
  mat: string;
  p: number;
  q: number;
  buyer: string;
  seller: string;
}

export interface ChronicleState {
  issues: ChronicleIssue[];
  nextAt: number;
  no: number;
  base?: Baseline;
  bigTrade?: BigTrade;
  /** Issues printed silently during the current catch-up. */
  pending?: number;
}

export function newChronicle(): ChronicleState {
  return { issues: [], nextAt: 0, no: 0 };
}

export function ensureChronicle(s: GameState): ChronicleState {
  const c = (s.chronicle ??= newChronicle());
  if (!Array.isArray(c.issues)) c.issues = [];
  if (!Number.isFinite(c.nextAt)) c.nextAt = 0;
  if (!Number.isFinite(c.no)) c.no = c.issues.length;
  return c;
}

function baseline(g: Game): Baseline {
  const s = g.s;
  const kills: Record<string, number> = {};
  const deaths: Record<string, number> = {};
  const gold: Record<string, number> = {};
  for (const a of s.agents) {
    kills[a.id] = a.kills;
    deaths[a.id] = a.deaths;
    gold[a.id] = Math.round(a.gold);
  }
  return {
    t: s.time,
    kills,
    deaths,
    gold,
    contracts: s.contracts?.fulfilled ?? 0,
    pKills: s.player.stats.kills,
    pDeaths: s.player.stats.deaths,
    pElite: s.player.stats.eliteKills ?? 0,
    pGold: Math.round(s.player.gold),
    supply: Math.round(moneySupply(s, g)),
    gran: granaryCounts(s),
  };
}

/** Who traded: any player in the game by name (S3.4a: never read as the acting one, trades happen in realm phases). */
function nameOf(g: Game, id: string): string {
  const pa = actorOf(g, id);
  if (pa) return charOf(g, pa).name;
  return isPlayerRef(id) ? 'an absent wayfarer' : g.sim.byId(id)?.name ?? 'a departed stranger';
}

/** Called for every order-book trade (live and offline). */
export function noteTrade(g: Game, mat: string, p: number, q: number, buyer: string, seller: string) {
  const c = ensureChronicle(g.s);
  const v = p * q;
  if (!Number.isFinite(v) || v <= 0) return;
  if (!c.bigTrade || v > c.bigTrade.p * c.bigTrade.q) c.bigTrade = { mat, p, q, buyer: nameOf(g, buyer), seller: nameOf(g, seller) };
}

export function tickChronicle(g: Game, quiet: boolean) {
  const s = g.s;
  const c = ensureChronicle(s);
  if (!c.base) {
    c.base = baseline(g);
    c.nextAt = s.time + ISSUE_EVERY;
    return;
  }
  if (s.time < c.nextAt) return;
  const iss = printIssue(g, false);
  c.nextAt = s.time + ISSUE_EVERY;
  if (quiet) c.pending = (c.pending ?? 0) + 1;
  else announce(g, iss);
}

/** After an offline catch-up: print a "while you were away" edition and announce what was printed. */
export function chronicleAfterCatchUp(g: Game, seconds: number) {
  const c = ensureChronicle(g.s);
  let last: ChronicleIssue | undefined;
  if (seconds >= 1800 && c.base && g.s.time - c.base.t >= 900) {
    last = printIssue(g, true);
    c.nextAt = g.s.time + ISSUE_EVERY;
    c.pending = (c.pending ?? 0) + 1;
  }
  const n = c.pending ?? 0;
  c.pending = 0;
  if (!n) return;
  last ??= c.issues[0];
  if (n === 1 && last) announce(g, last);
  else if (last) g.say('', `📰 ${n} issues of the Realm Chronicle went to press ${g.p.stats.playSeconds > 0 ? 'while you were away' : 'before you arrived'}. Latest: "${last.headline}" — Realm (R) › Chronicle.`, 'system', '#e8c87a');
}

function announce(g: Game, iss: ChronicleIssue) {
  g.say('', `📰 The Realm Chronicle, issue #${iss.no}: "${iss.headline}" — Realm (R) › Chronicle.`, 'system', '#e8c87a');
}

// ------------------------------------------------------------------ writing

const HEAD: Record<string, string[]> = {
  rise: ['{Mat} Climbs as {Crafts} Roar', '{Mat} Soars {pct}; Buyers Scramble', 'Run on {Mat} at the Trading Post', '{Mat} Fetches a Small Fortune', 'Hungry {Crafts} Drive {Mat} Up {pct}'],
  fall: ['{Mat} Tumbles as Stockpiles Swell', 'Glut of {Mat} Floods the Post', '{Mat} Sinks {pct}; Sellers Grumble', 'Bargain Season for {Mat}', '{Crafts} Fall Quiet; {Mat} Slides {pct}'],
  elite: ['{Name} Fells {n} Champions', 'Champion Slain! {Name} Claims the Glory', 'Titled Beasts Fall Before {Name}'],
  slayer: ['{Name} Leaves {n} Beasts in the Dust', 'Blade of the Day: {Name} Takes {n}', 'The Wilds Grow Quieter, Thanks to {Name}'],
  trade: ['{q} {Mat} Change Hands for {gold}', 'Record Deal: {Name} Buys {q} {Mat}', 'Coin Flows at the Post: {gold} for {Mat}'],
  deaths: ['Grim Tidings: {n} Adventurers Fall', 'A Hard Day for the Brave: {n} Deaths', 'The Healers Are Busy: {n} Fall in the Wilds'],
  contracts: ['Townsfolk Cheer as {n} Requests Are Filled', 'Contract Board Cleared {n} Times Over'],
  rich: ['{Name} Counts {gold} in the Vault', 'Coffers Swell for {Name}', 'Richest in the Realm: {Name}'],
  worldboss: ['{Boss} Falls in {Zone}!', 'The Earth Stills: {Boss} Slain', '{Name} Leads the Charge Against {Boss}', 'Heartstones for All: {Boss} Brought Down'],
  corner: ['{Name} Corners the {Mat} Market', 'Cornered! {Name} Clears {gold} on {Mat}', 'All the {Mat} in One Purse'],
  cornerFail: ['{Name}\'s {Mat} Gambit Collapses', 'Flood Breaks the {Mat} Corner', '{Name} Loses {gold} Hoarding {Mat}'],
  duel: ['{Name} Humbles {Foe} in {What}', 'Grudge Settled: {Name} Takes {gold} From {Foe}', '{Foe} Bested by Old Rival {Name}'],
  granary: ['{Name} Answers the {Season} Call', '{q} {Mat} for {Patron}: {Name} Delivers', 'Granary Pays {gold} for {Season} {Mat}'],
  granaryCall: ['Granary Calls for {Mat} This {Season}', '{Season} Call: {Patron} Want {Mat}', 'Wanted at the Field: {Mat}, by the Cartload'],
  gathering: ['{n} Guests at {Patron}\'s {Event}', '{Patron} Hosts the {Event}; {Name} Toasted', 'Town Turns Out for the {Event}'],
  quiet: ['A Quiet Turn of the Hourglass', 'Calm Roads, Steady Prices', 'Little Stirs in Hollowmarch'],
};

function crafts(mat: string): string {
  if (/^(ore|bar)_/.test(mat)) return 'Forges';
  if (/^(log|plank)_/.test(mat)) return 'Workbenches';
  if (/^(fish|food)_/.test(mat)) return 'Hearths';
  if (/^(herb|pot)_/.test(mat)) return 'Alembics';
  return 'Hunters';
}

/** Replace {keys}; returns null if a key is missing or a value is not printable. */
export function fill(tpl: string, vars: Record<string, string | number>): string | null {
  let ok = true;
  const out = tpl.replace(/\{(\w+)\}/g, (_, k) => {
    const v = vars[k];
    if (v === undefined || v === null || (typeof v === 'number' && !Number.isFinite(v))) {
      ok = false;
      return '';
    }
    return String(v);
  });
  if (!ok || /NaN|undefined|Infinity|\{|\}/.test(out)) return null;
  return out;
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;
const g0 = (v: number) => fmtGold(Math.round(v));

/** A nameless party as headlines write it ("; An Absent Wayfarer Toasted"); every real name is left as it is. */
export function headName(name: string): string {
  return /^an? (absent wayfarer|departed stranger)$/.test(name) ? name.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : name;
}

interface Lead {
  score: number;
  kind: string;
  vars: Record<string, string | number>;
}

export function printIssue(g: Game, away: boolean): ChronicleIssue {
  const s = g.s;
  const c = ensureChronicle(s);
  const h = ensureHistory(s);
  const b = c.base ?? baseline(g);
  const r = new RNG(((c.no + 1) * 2654435761) ^ Math.floor(s.time));
  const stories: string[] = [];
  const leads: Lead[] = [];
  const add = (tpl: string, vars: Record<string, string | number>) => {
    const t = fill(tpl, vars);
    if (t) stories.push(t);
  };

  // --- people
  const folk = [
    ...s.agents.map((a) => ({ name: a.name, gold: a.gold, dGold: a.gold - (b.gold[a.id] ?? a.gold), kills: Math.max(0, a.kills - (b.kills[a.id] ?? 0)), deaths: Math.max(0, a.deaths - (b.deaths[a.id] ?? 0)), deeds: a.deeds ?? [] })),
    { name: g.p.name, gold: g.p.gold, dGold: g.p.gold - b.pGold, kills: Math.max(0, g.p.stats.kills - b.pKills), deaths: Math.max(0, g.p.stats.deaths - b.pDeaths), deeds: [] as { t: number; text: string }[] },
  ];
  const rich = [...folk].sort((x, y) => y.gold - x.gold);
  if (rich[0] && rich[0].gold > 0) {
    const d = rich[0].dGold;
    add(`Wealth — {Name} leads the realm with {gold}${Math.abs(d) >= 1 ? ` ({sign}{dg} this edition)` : ''}.${rich[1] ? ' {Name2} follows with {gold2}.' : ''}`, { Name: rich[0].name, gold: g0(rich[0].gold), sign: d >= 0 ? '+' : '−', dg: g0(Math.abs(d)), Name2: rich[1]?.name ?? '', gold2: g0(rich[1]?.gold ?? 0) });
    leads.push({ score: 8 + r.range(0, 12), kind: 'rich', vars: { Name: rich[0].name, gold: g0(rich[0].gold) } });
  }
  const slayers = folk.filter((f) => f.kills > 0).sort((x, y) => y.kills - x.kills);
  const totalKills = folk.reduce((t, f) => t + f.kills, 0);
  if (slayers.length) {
    const rest = slayers.slice(1, 3).map((f) => `${f.name} (${f.kills})`).join(' and ');
    add(`Slayers — {Name} felled {n} foes${rest ? `, ahead of ${rest}` : ''}. {total} beasts fell in all.`, { Name: slayers[0].name, n: slayers[0].kills, total: totalKills });
    leads.push({ score: 12 + Math.min(25, slayers[0].kills / 12) + r.range(0, 12), kind: 'slayer', vars: { Name: slayers[0].name, n: slayers[0].kills } });
  }

  // --- elites (agent deeds + player counter)
  const eliteBy = folk.map((f) => ({ name: f.name, n: f.deeds.filter((d) => d.t >= b.t && d.text.startsWith('Slew the elite')).length })).filter((x) => x.n > 0);
  const pElite = Math.max(0, (s.player.stats.eliteKills ?? 0) - b.pElite);
  if (pElite) eliteBy.push({ name: g.p.name, n: pElite });
  eliteBy.sort((x, y) => y.n - x.n);
  const eliteTotal = eliteBy.reduce((t, x) => t + x.n, 0);
  if (eliteTotal) {
    add('Champions — {n} titled elites were brought down; {Name} claimed {k}.', { n: eliteTotal, Name: eliteBy[0].name, k: eliteBy[0].n });
    leads.push({ score: 30 + eliteBy[0].n * 8 + r.range(0, 12), kind: 'elite', vars: { Name: eliteBy[0].name, n: eliteBy[0].n } });
  }

  // --- grudges settled (challenge records written by ties.ts; each told by its winner, or once for a draw)
  const bouts: { name: string; foe: string; kind: string; wager: number }[] = [];
  for (const a of s.agents)
    for (const d of a.duels ?? []) if (d.t >= b.t && d.res > 0 && !isPlayerRef(d.vs)) bouts.push({ name: a.name, foe: d.name, kind: d.kind, wager: d.wager });
  if (bouts.length) {
    bouts.sort((x, y) => y.wager - x.wager);
    const top = bouts[0];
    const what = top.kind === 'race' ? 'a gathering race' : 'a sparring bout';
    add(`Grudges — {n} challenge{s} between rivals; {Name} bested {Foe} in {what}{w}.`, { n: bouts.length, s: bouts.length > 1 ? 's were settled' : ' was settled', Name: top.name, Foe: top.foe, what, w: top.wager ? ` for ${top.wager}g` : '' });
    if (top.wager >= 50) leads.push({ score: 16 + top.wager / 8 + r.range(0, 12), kind: 'duel', vars: { Name: top.name, Foe: top.foe, What: top.kind === 'race' ? 'a Gathering Race' : 'a Sparring Bout', gold: g0(top.wager) } });
  }

  // --- weekly guild contest (champions written by guilds.ts)
  const champ = (s.guilds?.champions ?? []).filter((c) => c && c.t >= b.t).pop();
  if (champ) add('Guilds — <{tag}> {Guild} won the weekly Guild Contest with {pts} points.', { tag: champ.tag, Guild: champ.name, pts: Math.round(champ.pts).toLocaleString() });

  // --- guild feuds (outcomes written by feuds.ts)
  const feud = (s.guilds?.feuds ?? []).filter((f) => f && f.t >= b.t).pop();
  if (feud) {
    const [w, l, pw, pl] = feud.winner === 'b' ? [feud.tagB, feud.tagA, feud.ptsB, feud.ptsA] : [feud.tagA, feud.tagB, feud.ptsA, feud.ptsB];
    if (feud.winner && feud.truce) add('Feuds — <{w}> got the better of <{l}> in a guild feud, {pw} points to {pl}, and the two guilds then signed a truce.', { w, l, pw: pw.toLocaleString(), pl: pl.toLocaleString() });
    else if (feud.winner && feud.pot) add('Feuds — <{w}> beat <{l}> in a guild feud, {pw} points to {pl}, and took home a {pot}g wager.', { w, l, pw: pw.toLocaleString(), pl: pl.toLocaleString(), pot: feud.pot.toLocaleString() });
    else if (feud.winner) add('Feuds — <{w}> got the better of <{l}> in a guild feud, {pw} points to {pl}.', { w, l, pw: pw.toLocaleString(), pl: pl.toLocaleString() });
    else add('Feuds — the feud between <{w}> and <{l}> ended dead even, {pw} points apiece.', { w, l, pw: pw.toLocaleString() });
  }

  // --- world bosses (kill log written by worldboss.ts)
  const wbKills = (s.worldBoss?.kills ?? []).filter((k) => k.t >= b.t && WORLD_BOSS[k.boss]);
  if (wbKills.length) {
    const k = wbKills[0];
    const more = wbKills.length > 1 ? ` ${wbKills.length - 1} more colossi fell this edition.` : '';
    add(`Colossi — {Boss} fell in {Zone} to {n} adventurers{top}.${more}`, { Boss: WORLD_BOSS[k.boss].name, Zone: ZONES[k.zone]?.name ?? 'the wilds', n: k.n, top: k.top.length ? `; ${k.top[0]} struck hardest` : '' });
    leads.push({ score: 34 + wbKills.length * 6 + r.range(0, 12), kind: 'worldboss', vars: { Boss: WORLD_BOSS[k.boss].name, Zone: ZONES[k.zone]?.name ?? 'the Wilds', Name: k.top[0] ?? 'the Realm' } });
  }

  // --- the week's riddle (first solvers written by notices.ts)
  const rid = riddleStory(s, b.t);
  if (rid) stories.push(rid);

  // --- market movers (snapshot prices at the start of the period vs now)
  const latest = h.snaps[h.snaps.length - 1];
  const movers: { mat: string; before: number; after: number; ch: number }[] = [];
  if (latest)
    for (const m of MATERIALS) {
      const before = priceAt(h, m.id, b.t);
      const after = latest.prices[m.id];
      if (!before || !after || latest.t <= b.t) continue;
      movers.push({ mat: m.id, before, after, ch: (after - before) / before });
    }
  const up = movers.filter((x) => x.ch >= 0.05).sort((x, y) => y.ch - x.ch)[0];
  const down = movers.filter((x) => x.ch <= -0.05).sort((x, y) => x.ch - y.ch)[0];
  if (up || down) {
    const parts: string[] = [];
    if (up) parts.push(`${matName(up.mat)} rose ${pct(up.ch)} to ${up.after}g`);
    if (down) parts.push(`${matName(down.mat)} fell ${pct(down.ch)} to ${down.after}g`);
    add(`Market — ${parts.join('; ')}.`, {});
    for (const mv of [up, down]) if (mv && Math.abs(mv.ch) >= 0.12) leads.push({ score: 14 + Math.abs(mv.ch) * 100 + r.range(0, 12), kind: mv.ch > 0 ? 'rise' : 'fall', vars: { Mat: matName(mv.mat), Crafts: crafts(mv.mat), pct: pct(mv.ch) } });
  } else if (movers.length) add('Market — prices held steady at the Trading Post.', {});

  // --- biggest trade
  const bt = c.bigTrade;
  if (bt && MAT[bt.mat]) {
    const tot = bt.p * bt.q;
    add('Deal of the day — {buyer} bought {q}× {Mat} from {seller} at {p}g apiece ({gold}).', { buyer: bt.buyer, seller: bt.seller, q: bt.q, Mat: matName(bt.mat), p: Math.round(bt.p * 10) / 10, gold: g0(tot) });
    leads.push({ score: 8 + Math.min(40, tot / 150) + r.range(0, 12), kind: 'trade', vars: { q: bt.q, Mat: matName(bt.mat), gold: g0(tot), Name: bt.buyer } });
  }

  // --- corners and changed callings (merchants.ts)
  const ms = merchantStories(s, b.t);
  stories.push(...ms.stories);
  if (ms.lead) leads.push({ ...ms.lead, score: ms.lead.score + r.range(0, 12) });

  // --- the Granary's order post (granary.ts)
  const gs = granaryStories(s, b.t, b.gran);
  stories.push(...gs.stories);
  if (gs.lead) leads.push({ ...gs.lead, score: gs.lead.score + r.range(0, 12) });

  // --- deaths
  const fallen = folk.filter((f) => f.deaths > 0).sort((x, y) => y.deaths - x.deaths);
  const totalDeaths = folk.reduce((t, f) => t + f.deaths, 0);
  if (fallen.length) {
    const cause = [...fallen[0].deeds].reverse().find((d) => d.t >= b.t && d.text.startsWith('Was slain by'));
    const foe = cause ? cause.text.replace(/^Was slain by (an? )?/, '').replace(/\.$/, '') : '';
    const mob = foe ? `${/^[aeiou]/i.test(foe) ? 'an' : 'a'} ${foe}` : '';
    add(`Obituaries — {n} fell in the wilds. {Name} went down {k} time${fallen[0].deaths > 1 ? 's' : ''}${mob ? ', last to {mob}' : ''}.`, { n: totalDeaths, Name: fallen[0].name, k: fallen[0].deaths, mob });
    if (totalDeaths >= 4) leads.push({ score: 10 + Math.min(30, totalDeaths * 0.6) + r.range(0, 12), kind: 'deaths', vars: { n: totalDeaths } });
  }

  // --- contracts
  const cn = Math.max(0, (s.contracts?.fulfilled ?? 0) - b.contracts);
  if (cn) {
    add('Town — {n} Contract Board request{s} filled for the townsfolk.', { n: cn, s: cn > 1 ? 's were' : ' was' });
    if (cn >= 3) leads.push({ score: 9 + cn + r.range(0, 12), kind: 'contracts', vars: { n: cn } });
  }
  // --- patron standing won and gear orders forged (deeds written by contracts.ts)
  const regard: { name: string; text: string }[] = [];
  let forged = 0;
  for (const a of s.agents)
    for (const d of a.deeds ?? []) {
      if (d.t < b.t) continue;
      if (d.text.startsWith('Won the regard of ') && !/now Familiar\.$/.test(d.text)) regard.push({ name: a.name, text: d.text.slice('Won the regard of '.length).replace(/\.$/, '') });
      else if (d.text.startsWith('Forged a') && / for /.test(d.text)) forged++;
    }
  if (regard.length || forged) {
    const top = regard[regard.length - 1];
    const parts: string[] = [];
    if (top) parts.push(`${top.name} won the regard of ${top.text.replace(': now', ' and is now')}`);
    if (regard.length > 1) parts.push(`${regard.length - 1} more rose in a patron's esteem`);
    if (forged) parts.push(`${forged} made-to-order piece${forged > 1 ? 's were' : ' was'} delivered by adventurers`);
    add(`Patrons — ${parts.join('; ')}.`, {});
  }

  // --- patron gatherings (gatherings.ts)
  const gt = gatheringStories(s, b.t);
  stories.push(...gt.stories);
  if (gt.lead) leads.push({ ...gt.lead, score: gt.lead.score + r.range(0, 12) });

  // --- trade caravans (guards' deeds, caravans.ts)
  stories.push(...caravanStories(g, b.t));

  // --- the far landmarks: adventurers' visits (their deeds) and the omens seen (places.ts)
  stories.push(...placeStories(g, b.t));

  // --- the season's work before this one (seasonwork.ts)
  stories.push(...seasonWorkStories(g, b.t));

  // --- treasury (snapshots inside the period)
  let fa = 0;
  let si = 0;
  for (const sn of h.snaps) if (sn.t > b.t) {
    fa += sn.faucet;
    si += sn.sink;
  }
  const sup = moneySupply(s, g);
  if (fa || si) {
    const ch = b.supply > 0 ? (sup - b.supply) / b.supply : 0;
    add(`Treasury — {fa} entered the realm and {si} left it; coin in circulation ${ch >= 0 ? 'grew' : 'shrank'} {pct} to {sup}.`, { fa: g0(fa), si: g0(si), pct: pct(ch), sup: g0(sup) });
  }

  // --- headline
  leads.sort((x, y) => y.score - x.score);
  let headline: string | null = null;
  for (const l of leads) {
    const { Name } = l.vars;
    headline = fill(r.pick(HEAD[l.kind]), typeof Name === 'string' ? { ...l.vars, Name: headName(Name) } : l.vars);
    if (headline) break;
  }
  headline ??= r.pick(HEAD.quiet);
  if (!stories.length) stories.push('The roads were quiet and the Trading Post half asleep. The scribes await livelier days.');

  const iss: ChronicleIssue = { no: ++c.no, t: Math.round(s.time), from: Math.round(b.t), headline, stories, ...(away ? { away: true } : {}) };
  c.issues.unshift(iss);
  if (c.issues.length > ISSUE_CAP) c.issues.length = ISSUE_CAP;
  c.base = baseline(g);
  c.bigTrade = undefined;
  return iss;
}
