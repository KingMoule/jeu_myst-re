/**
 * The chances of the item book (data/itembook.ts): parts off beasts, finds beside a harvest, bosses' spoils.
 *
 * **Own dice.** Every roll is a hash of the realm's seed, who rolls, the row and a running count of theirs, never a draw of
 * `g.r` or `sim.r`: a new entry moves no old roll. **Bad luck.** A player's misses at a good are counted (`p.dry`, saved,
 * optional): at the row's `dry` the next is sure. A quest that waits on the good halves that. Adventurers have no count.
 */
import { FIND_TOOLS, GATED, beastRows, bossRows, findRows, pouched, toolsOf, type BookRow } from '../data/itembook';
import { MAT, NODE_DEF } from '../data/items';
import type { BOOKSAID } from '../data/names';
import { MONSTER, MONSTERS, ZONES } from '../data/monsters';
import type { QuestDef } from '../data/quests';
import { levelForXp, type SkillId } from '../data/skills';
import { refOf } from './actor';
import type { Game, Monster, Ref } from './game';
import { countMat, removeMat } from './inventory';
import { activeRuns } from './quests';
import type { AgentState, PlayerState } from './state';
import { noteTrophy, tellTrophy } from './trophies';

/** Elites and camp leaders: their parts' odds, and how much a miss counts. */
const STRONG = { odds: 3, count: 5 };
/** A tool of the hunt: what it does to the odds, and how often a part taken uses it up. */
const TOOL = { odds: 2, wear: 1 / 20 };

/** 0..1, the same for the same four numbers (`count`: any number that moves between two rolls). */
export function ownRoll(seed: number, who: string, count: number, late: number): number {
  let h = Math.imul(seed ^ late, 0x9e3779b1);
  for (let i = 0; i < who.length; i++) h = Math.imul(h ^ who.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15) ^ Math.floor(count), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const between = (row: BookRow, roll: number): number => row.min + Math.floor(roll * (row.max - row.min + 1));

/** Does a step the player is at ask for this good (to have, to give, or to hold)? */
export function questAsks(g: Game, id: string): boolean {
  return activeRuns(g).some(([def, run]) => asksFor(def.steps[run.s], id));
}
type Step = QuestDef['steps'][number];
function asksFor(st: Step | undefined, id: string): boolean {
  const has = (c: Step['goal']): boolean => ('any' in c ? c.any.some(has) : 'have' in c ? c.have === id : 'act' in c && c.act === 'give' && c.id === id);
  return !!st && (has(st.goal) || !!st.holding?.some((h) => h.id === id));
}

/** One roll of the acting player at `row`: how many fall (0: none). `odds`: times the row's chance; `count`: what a miss adds. */
function playerRoll(g: Game, row: BookRow, n: number, odds: number, count: number): number {
  const p = g.p;
  const who = refOf(g);
  if (row.chance >= 1 && odds >= 1) return between(row, ownRoll(g.s.seed, who, n, row.late + 2));
  const dry = (p.dry?.[row.id] ?? 0) + count;
  const sure = questAsks(g, row.id) ? row.dry / 2 : row.dry;
  if (dry < sure && ownRoll(g.s.seed, who, n, row.late) >= row.chance * odds) {
    (p.dry ??= {})[row.id] = Math.round(dry * 100) / 100;
    return 0;
  }
  if (p.dry) delete p.dry[row.id];
  noteTrophy(p, row.id);
  return between(row, ownRoll(g.s.seed, who, n, row.late + 2));
}

/** The part a paid kill leaves the acting player (Game.rewardPlayerKill), at weight `w`. The tool of its land in the bags helps, and may be used up. */
export function playerPart(g: Game, m: Monster, row: BookRow, w: number): number {
  const strong = !m.def.regional && (m.elite || m.leader);
  // (a named beast's own trophy is no part: no tool helps)
  const tool = row.chance < 1 && !m.def.regional ? toolsOf(m.def.zone).find((id) => countMat(g.p.inv, id) > 0) : undefined;
  const n = playerRoll(g, row, g.p.stats.kills, (strong ? STRONG.odds : 1) * (tool ? TOOL.odds : 1) * w, (strong ? STRONG.count : 1) * w);
  if (n && tool && ownRoll(g.s.seed, refOf(g), g.p.stats.kills, row.late + 4) < TOOL.wear) {
    removeMat(g.p.inv, tool, 1);
    g.toast(`Your ${MAT[tool].name} has done its work.`, '#d8a088');
    g.emit('inv');
  }
  return n;
}

/** An adventurer's word on what has just happened to them (items2.md §2.7): news, on the chat's own dice (chatter.ts `saw`). */
export function bookSaid(g: Game, a: AgentState | undefined, kind: keyof typeof BOOKSAID, slots: Record<string, string>): void {
  if (a?.online) g.sim.chatter.saw(`book.${kind}`, a, undefined, slots);
}

/** The part a kill leaves an adventurer (Sim.rewardAgentKill). `zone`: the beast's land, for the tool in their bag. */
export function agentPart(g: Game, a: AgentState, row: BookRow, zone: number | undefined, w: number): number {
  let tool: string | undefined;
  if (zone !== undefined) for (const id of toolsOf(zone)) if (a.bag[id] > 0) tool = id;
  if (ownRoll(g.s.seed, a.id, a.kills, row.late) >= row.agents * (tool ? TOOL.odds : 1) * w) return 0;
  if (tool && ownRoll(g.s.seed, a.id, a.kills, row.late + 4) < TOOL.wear) {
    if (--a.bag[tool] <= 0) delete a.bag[tool];
    bookSaid(g, a, 'tool', { tool: MAT[tool].name });
  }
  return between(row, ownRoll(g.s.seed, a.id, a.kills, row.late + 2));
}

/**
 * A find of the acting player's, for the record their encyclopedia is made of. Parts and spoils need nothing: they fall
 * through `dropLoot` while the kill is being recorded.
 * MERGE with the encyclopedia (docs/design/wiki.md §2.1): the body is `noteHaul(g, at, id, n, n); noteGot(g, id, n);` (spoils.ts).
 */
function noteFind(_g: Game, _at: string, _id: string, _n: number): void {}

/** The skill that works a place of finds. */
const skillAt = (at: string): SkillId => NODE_DEF[at]?.skill ?? (at.startsWith('crop_') ? 'cultivation' : 'trapping');
/** Is `m` of a camp? Its part is its crew's then (`crewParts`), not of the adventurer who struck it. */
export const ofCrew = (m: Monster): boolean => m.camp !== undefined;
/**
 * A camp is cleared by adventurers, before their eyes or not: each beast they felled rolls its part once, at the player's odds,
 * for one of them, drawn by share. (Nobody hunts a camp's own kinds while the player is away: this is how their parts reach the market.)
 */
export function crewParts(g: Game, felled: readonly Monster[], credit: ReadonlyMap<Ref, number>): void {
  const crew: [AgentState, number][] = [];
  let all = 0;
  for (const [ref, v] of credit) {
    const a = g.sim.byId(ref);
    if (a && v > 0) crew.push([a, v]), (all += v);
  }
  if (!crew.length) return;
  felled.forEach((m, k) => {
    for (const d of m.def.drops) {
      if (!d.late) continue;
      const row = d as BookRow;
      const n = Math.floor(g.s.time) * 31 + k;
      if (ownRoll(g.s.seed, 'crew', n, row.late) >= row.chance * (m.elite || m.leader ? STRONG.odds : 1)) continue;
      let at = ownRoll(g.s.seed, 'crew', n, row.late + 4) * all;
      const [a] = crew.find(([, v]) => (at -= v) < 0) ?? crew[0];
      a.bag[row.id] = (a.bag[row.id] ?? 0) + between(row, ownRoll(g.s.seed, 'crew', n, row.late + 2));
      bookSaid(g, a, 'part', { part: MAT[row.id].name, beast: m.def.name });
    }
  });
}

/** The tools that double the finds of a place: at water the flies, at veins and crags the glass. */
function findTools(at: string): readonly string[] {
  const skill = NODE_DEF[at]?.skill;
  return skill === 'fishing' ? FIND_TOOLS.water : skill === 'mining' || skill === 'stonewright' ? FIND_TOOLS.rock : NO_TOOL;
}
const NO_TOOL: readonly string[] = [];

/** The first part or find in hand ties the pouch to their belt: said once. */
export function tiePouch(g: Game, id: string): void {
  if (g.p.stats.pouch || !pouched(id)) return;
  g.p.stats.pouch = 1;
  g.system('You tie a pouch to your belt. Parts and finds go in it, and take no room in your bags.', '#e0c890');
}

/** Is their skill enough for a find that asks a level? */
const reaches = (xp: Readonly<Record<SkillId, number>>, at: string, row: BookRow): boolean => !row.level || levelForXp(xp[skillAt(at)]) >= row.level;

/** Of a far hunter's kills in a land, how many are of each kind that is met on the realm alone, of each that keeps to camps, and of the first beast of all, which hunters outgrow in an hour. */
const FAR = { wild: 0.15, camp: 0.02, first: 0.05 };
const FAR_ROWS: ReadonlyMap<number, { row: BookRow; level: number; share: number; solo: boolean }[]> = (() => {
  const by = new Map<number, { row: BookRow; level: number; share: number; solo: boolean }[]>();
  for (const d of Object.values(MONSTER)) {
    const first = d === MONSTERS[0];
    if (d.regional || !(d.realm || d.campOnly || first)) continue;
    for (const row of beastRows(d.id)) {
      if (!by.has(d.zone)) by.set(d.zone, []);
      by.get(d.zone)!.push({ row, level: ZONES[d.zone].minLevel + d.levelOffset, share: d.realm ? FAR.wild : first ? FAR.first : FAR.camp, solo: first });
    }
  }
  return by;
})();
/**
 * An adventurer far from every player hunts by the hour, and only the lands' plain kinds near their level are counted out.
 * Some of those kills were of others: their parts, or nobody would ever sell one. `realm`: the shared realm, with its own
 * kinds, and the camps' (solo, crews clear those: `crewParts`).
 */
export function farParts(g: Game, a: AgentState, zone: number, level: number, kills: number, realm: boolean): void {
  const rows = FAR_ROWS.get(zone);
  if (!rows || !(kills > 0)) return;
  const tool = toolsOf(zone).some((id) => a.bag[id] > 0) ? TOOL.odds : 1;
  for (const { row, level: from, share, solo } of rows) {
    if (level + 2 < from || !(solo || realm)) continue;
    const n = Math.floor(kills * share * row.agents * tool + ownRoll(g.s.seed, a.id, a.kills, row.late + 6));
    if (n > 0) a.bag[row.id] = (a.bag[row.id] ?? 0) + n;
  }
}

/** A level that opens a find: one line, and no word of what it is. */
export function tellReach(g: Game, skill: SkillId, before: number, after: number): void {
  if (skill !== 'trapping' && skill !== 'cultivation') return;
  if (GATED.some((f) => f.level > before && f.level <= after && skillAt(f.at) === skill))
    g.system(skill === 'trapping' ? 'Your snares reach a little deeper than they did.' : 'You see more in a row than you did.', '#7dff9a');
}

/** After `count` harvests, catches or reaped rows of the acting player at `at` (a node kind, a crop, a warren). (x, y): where the news floats. */
export function playerFinds(g: Game, at: string, count: number, x: number, y: number): void {
  for (const row of findRows(at)) {
    if (!reaches(g.p.xp, at, row)) continue;
    let n = 0;
    let made = 0;
    const tool = findTools(at).find((id) => countMat(g.p.inv, id) > 0);
    // (no one count of theirs moves with every kind of harvest: the clock and the misses together do)
    for (let k = 0; k < count && k < 200; k++) {
      const one = playerRoll(g, row, Math.floor(g.s.time * 4) * 211 + (g.p.dry?.[row.id] ?? 0) * 7 + k, tool ? TOOL.odds : 1, 1);
      if (one) (n += one), made++;
    }
    if (!n) continue;
    if (tool && ownRoll(g.s.seed, refOf(g), Math.floor(g.s.time * 4), row.late + 4) < 1 - (1 - TOOL.wear) ** made) {
      removeMat(g.p.inv, tool, 1);
      g.toast(`Your ${MAT[tool].name} has done its work.`, '#d8a088');
    }
    const m = MAT[row.id];
    noteFind(g, at, row.id, n);
    g.giveMat(refOf(g), row.id, n);
    tiePouch(g, row.id);
    // (not `g.float`: that draws an old die for its place)
    g.floaters.push({ x: x + 0.5, y: y - 1.5, text: `${m.icon} ${n > 1 ? `${n} ` : ''}${m.name}!`, color: m.color, t: 0, big: true, small: false, of: refOf(g) });
    g.say('', `${m.icon} You turned up something odd: ${n > 1 ? `${n} ` : ''}[${m.name}].`, 'loot', m.color);
    g.emit('sfx', 'rare');
  }
}

/** The same for an adventurer, live (`count` 1) or over a step; `moved`: a number of theirs that moves with the work (their xp in it). */
export function agentFinds(g: Game, a: AgentState, at: string, count: number, moved: number): void {
  for (const row of findRows(at)) {
    if (!reaches(a.xp, at, row)) continue;
    const tool = findTools(at).find((id) => a.bag[id] > 0);
    const n = Math.floor(count * row.agents * (tool ? TOOL.odds : 1) + ownRoll(g.s.seed, a.id, moved, row.late));
    if (!(n > 0)) continue;
    a.bag[row.id] = (a.bag[row.id] ?? 0) + n;
    bookSaid(g, a, 'find', { find: MAT[row.id].name });
    if (tool && ownRoll(g.s.seed, a.id, moved, row.late + 4) < 1 - (1 - TOOL.wear) ** n) {
      if (--a.bag[tool] <= 0) delete a.bag[tool];
      bookSaid(g, a, 'tool', { tool: MAT[tool].name });
    }
  }
}

/** A boss's own spoils for the acting player, on the ground at (x, y). `depth`: a warden's. */
export function playerSpoils(g: Game, boss: string, x: number, y: number, depth = Infinity): void {
  for (const row of bossRows(boss)) {
    if (depth < (row.depth ?? 0)) continue;
    const n = playerRoll(g, row, g.p.stats.kills, 1, 1);
    if (!n) continue;
    g.dropLoot(x, y + 0.3, { kind: 'mat', id: row.id, qty: n }, 0);
    g.say('', `${MAT[row.id].icon} It leaves something of its own: [${MAT[row.id].name}].`, 'loot', MAT[row.id].color);
  }
}

/** The same for an adventurer; `times`: how many of them fell (a run down the Stair). */
export function agentSpoils(g: Game, a: AgentState, boss: string, times = 1, depth = Infinity): void {
  for (const row of bossRows(boss)) {
    if (depth < (row.depth ?? 0)) continue;
    const n = Math.floor(times * row.agents + ownRoll(g.s.seed, a.id, a.kills + depthSalt(depth), row.late));
    if (!(n > 0)) continue;
    a.bag[row.id] = (a.bag[row.id] ?? 0) + n * between(row, ownRoll(g.s.seed, a.id, a.kills, row.late + 2));
    tellTrophy(g, a, row.id, boss);
  }
}
const depthSalt = (d: number) => (Number.isFinite(d) ? d * 7919 : 0);

/** Repairs a loaded `p.dry`: only counts of goods this build knows; an empty one goes whole. */
export function sanitizeDry(p: PlayerState): void {
  const dry = p.dry as unknown;
  if (dry && typeof dry === 'object' && !Array.isArray(dry)) {
    const d = dry as Record<string, unknown>;
    for (const id of Object.keys(d)) if (!MAT[id] || !(typeof d[id] === 'number' && Number.isFinite(d[id]) && (d[id] as number) >= 0)) delete d[id];
    if (Object.keys(d).length) return;
  }
  delete p.dry;
}
