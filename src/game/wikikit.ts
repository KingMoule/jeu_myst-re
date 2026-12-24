import { fmtNum } from '../core/util';
import { MAT, NODE_DEF, SLOT_NAMES, type Slot } from '../data/items';
import type { ClayId } from '../data/kiln';
import { CAMP_KIND, MONSTER, ZONES } from '../data/monsters';
import type { Recipe, StationId } from '../data/recipes';
import { levelProgress, SKILL_BY_ID, type SkillId } from '../data/skills';
import { ACTS, CHIPS, HOW, LISTS, midway, NAV_HOME, type ResWord } from '../data/wiki/site';
import { BOSSES } from '../data/wikidefs';
import { gatherTuning, playerGatherSet } from './attune';
import type { Game } from './game';
import { GOALS, goalOpen, goalText } from './goals';
import { countMat } from './inventory';
import { digTime } from './kiln';
import { loreTuning } from './lore';
import { avgPrice } from './market';
import { recipeLabel } from './recipebook';
import type { ArticleHead } from './wiki';
import { RESOURCE, ref, stationList, type Known, type Resource } from './wikiknown';
import type { Act, Entry, Fact, Need, Ref } from './wikitypes';

/**
 * What the builders of the Marchbook's pages share (docs/design/wiki2.md §4): links, paths, chips, the game's own numbers.
 * A name of the game's tables goes through `ref` (null: leave the row out); a name of the player's own record through `own`,
 * which never loses it. DOM-free; reads only.
 */

/** Sentences of the core's that site.ts has no words for yet. */
export const SAY = {
  /** The infobox's last row; its value is `leftLine`. */
  nextPage: 'Next page of notes',
  /** Where from, when only the Trading Post is left to say. */
  noSource: 'You have not found where it comes from yet.',
  /** Where it is, before the page that tells it: with `leftLine`. */
  notNoted: (left: string): string => `Not noted yet: ${left}.`,
  noAsk: 'Nobody is selling one now',
  /** A good in the bags that never came by the reader's own hands. */
  bought: 'You hold some, but none came by your own hands. Your notes start when one does.',
  notHad: 'You have not had one yet.',
  /** The lead of a good with neither a source nor a use in sight. */
  listed: (title: string, group: string): string => `**${title}** is a good the Trading Post lists under ${group}.`,
  collected: 'Collected',
  coop: 'Hen coop',
  hive: 'Beehive',
  field: 'Tilled Field',
  shadeBed: 'Shaded croft bed',
  post: 'Trading Post',
  counter: 'General Goods',
  inVault: (n: number): string => `${fmtNum(n)} in the Vault`,
  edge: (pct: number): string => `+${pct}% Damage, twice that against elites and bosses`,
  mends: 'Mends the gear you wear',
  gives: 'Gives',
  time: 'Time',
  xpTo: (n: number, trade: string, level: number): string => `${fmtNum(n)} more to ${trade} ${level}`,
  way: 'Show me the way',
  /** The table of what a node can be worked for, and its column. */
  aims: 'What you can work it for',
  perMinute: 'XP a minute',
  rateNote: 'XP a minute: at your level, with your speed.',
  /** The same under a bench's list, whose goods run out. */
  makeNote: 'XP a minute: at your level, while the goods last.',
  gear: 'Gear',
  /** Under a trade's level table. */
  onward: (ahead: number): string => `Shown up to ${ahead} levels past your own.`,
  /** The Kind of what opens in a trade, when it is no recipe. */
  kinds: { work: 'To work', technique: 'Technique', rune: 'At the runes', more: 'Room for more' },
  plots: (n: number): string => `${n} plots on the Tilled Field`,
  snares: (n: number): string => `${n} snares set at once`,
  /** What it feeds: the goods a trade hands another. */
  feedTrade: 'Trade',
  feedWith: 'With',
  everyTime: 'every time',
  next: (what: string): string => `Next: ${what}`,
  health: (n: number, level: number): string => `${fmtNum(n)} at level ${level}`,
  stands: 'Stands',
  /** A patron's recipe the reader may not make yet. */
  secret: 'Patron secret',
  trust: (tier: string, patron: string): string => `needs ${tier} with ${patron}`,
  /** What a good is gathered from when both have one name. */
  wild: { herb: 'the wild herb of its name', crop: 'the crop of its name', clay: 'a clay bank' } as Partial<Record<ResWord, string>>,
} as const;

// ------------------------------------------------------------------ links

export const HOME: Ref = { id: 'home', text: NAV_HOME };
export const plain = (text: string): Ref => ({ id: '', text });
/** A name the player's own record holds: a link when it has a page, else the name alone. */
export const own = (k: Known, id: string, text: string): Ref => ref(k, id, { text }) ?? plain(text);
/** Those that are known. */
export const refs = (...list: (Ref | null)[]): Ref[] => list.filter((r): r is Ref => !!r);
/** The first of each page. */
export const once = (list: readonly Ref[]): Ref[] => [...new Map(list.map((r) => [r.id, r])).values()];
/** For a lead: `[[id|text]]`; `mid`: a name with an article inside a sentence. */
export const inLead = (r: Ref): string => (r.id ? `[[${r.id}|${midway(r.text)}]]` : midway(r.text));

/** The page of a station. */
export const stationRef = (k: Known, st: StationId): Ref => own(k, stationList(st), LISTS[`making.${st}`].name);
export const tradeRef = (k: Known, skill: SkillId): Ref => own(k, `skill.${skill}`, SKILL_BY_ID[skill].name);
/** "Smithing 12". */
export const atLevel = (skill: SkillId, level: number): string => `${SKILL_BY_ID[skill].name} ${level}`;
/** What a recipe makes: its page, a piece of gear at its own row there; a pack, which has no page, at the station's list. */
export function outRef(k: Known, r: Recipe): Ref | null {
  const text = recipeLabel(r);
  if (r.outMat) return ref(k, `item.${r.outMat.id}`);
  return ref(k, r.outGear ? `gear.${r.outGear.base}` : stationList(r.station), { text, row: r.id });
}

/** A chip's name: a land, a slot, a group of goods, or one of site.ts CHIPS. */
function chipName(k: Known, chip: string): string {
  if (chip in CHIPS) return CHIPS[chip as keyof typeof CHIPS];
  // (a felled beast stands under its land before that land has a page)
  const land = ZONES[Number(/^land\.(\d+)$/.exec(chip)?.[1] ?? -1)]?.name;
  return SLOT_NAMES[chip as Slot] ?? land ?? chip;
}
/** The lists a page stands in; where it stands under a chip, that alone. */
export function catsOf(k: Known, e: Entry): Ref[] {
  return e.cats.filter((c) => c.includes('#') || !e.cats.some((x) => x.startsWith(`${c}#`))).flatMap((c) => {
    const [id, chip] = c.split('#');
    return refs(ref(k, id, chip ? { chip, text: chipName(k, chip) } : {}));
  });
}
/** Main page, the list, and with `chip` its part. */
export const crumbs = (k: Known, list: string, chip?: string): Ref[] => [HOME, ...refs(ref(k, list), chip ? ref(k, list, { chip, text: chipName(k, chip) }) : null)];

/** The thing behind a key of the record (game/spoils.ts), an elite's (`*`) with its kind; a camp's cache by the camp's name, without a page. */
export function sourceOf(record: string): { id: string; name: string } | null {
  const key = record.replace(/\*$/, '');
  if (/^camp\d$/.test(key)) return { id: '', name: CAMP_KIND[Number(key.slice(4))]?.name ?? 'A camp' };
  const boss = BOSSES.find((b) => b.record === key);
  if (boss) return { id: `boss.${boss.key}`, name: boss.name };
  if (Object.hasOwn(MONSTER, key)) return { id: `beast.${key}`, name: MONSTER[key].regional?.title ?? MONSTER[key].name };
  if (Object.hasOwn(RESOURCE, key)) return { id: `res.${key}`, name: RESOURCE[key].name };
  return null;
}

/** How a resource's good is had. */
export const HOW_WORD: Readonly<Record<ResWord, string>> = { tree: HOW.felled, vein: HOW.mined, water: HOW.fished, herb: HOW.picked, crop: HOW.grown, warren: HOW.snared, crag: HOW.cut, clay: HOW.dug };

// ------------------------------------------------------------------ the reader's numbers

/** "9.4 g". */
export const gold = (n: number): string => `${n.toLocaleString('en-US', { maximumFractionDigits: n < 1000 ? 1 : 0 })} g`;
/** The hour's average at the Trading Post; null when nothing has been sold there that is remembered. */
export const priceOf = (g: Game, id: string): number | null => (g.s.market.history[id]?.length ? Math.round(avgPrice(g.s.market, id, g.now) * 10) / 10 : null);
export const priceText = (g: Game, id: string): string | null => {
  const p = priceOf(g, id);
  return p === null ? null : gold(p);
};
/** "once", "twice", "5 times". */
export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${fmtNum(n)} times`);
/** "2.1 s". */
export const secs = (n: number): string => `${Math.round(n * 10) / 10} s`;
/** "10 min", "45 s", "1 h 30 min". */
export function lasting(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(' ') || '0 s';
}

/** What a recipe takes, as chips: what is in the bags and in the Vault, that part named. */
export const needs = (g: Game, inputs: readonly { id: string; qty: number }[]): { chips: Need[] } => ({
  chips: inputs.map(({ id, qty }) => {
    const vault = countMat(g.p.stash, id);
    return { id, need: qty, have: countMat(g.p.inv, id) + vault, ...(vault > 0 && { vault }) };
  }),
});

/** Seconds a craft takes this player (Game's own formula). */
export const craftSecs = (g: Game, r: Recipe): number => r.time * Math.max(0.5, 1 - (g.level(r.skill) - r.level) * 0.01);
/** Seconds a harvest takes this player; `what`: a catch chosen there (its own time and level). null for what grows or fills by itself. */
export function workSecs(g: Game, r: Resource, what?: { level: number; time: number }): number | null {
  if (r.word === 'clay') return digTime(g, r.key as ClayId);
  const def = NODE_DEF[r.key];
  if (!def) return null;
  const speed = g.stats.gatherSpeed + gatherTuning(playerGatherSet(g.p), def.skill).speed + loreTuning(g.s, def, g.actor.mine).speed;
  // (the game's `gatherTime` reads nothing of the node but its kind)
  return g.gatherTime({ def } as Parameters<Game['gatherTime']>[0], g.level(def.skill), speed, what);
}
/** XP a minute, at the player's level and speed; null while the level is not there, or with no time to it. */
export const perMinute = (g: Game, skill: SkillId, level: number, xp: number, sec: number | null): number | null =>
  sec && g.level(skill) >= level ? Math.round((xp * 60) / sec) : null;
/** "14, 23 more to Smithing 13"; the XP alone while the level is not there, and at the top. */
export function xpText(g: Game, skill: SkillId, level: number, xp: number): string | number {
  const at = levelProgress(g.p.xp[skill] ?? 0);
  if (g.level(skill) < level || !at.need || !(xp > 0)) return xp;
  return `${fmtNum(xp)}, ${SAY.xpTo(Math.ceil((at.need - at.cur) / xp), SKILL_BY_ID[skill].name, at.level + 1)}`;
}

// ------------------------------------------------------------------ what comes next

/** How far the next page of notes is: "4 more harvests". A beast's in kills: no more than so many, for an elite is worth several. */
export function leftLine(a: Pick<ArticleHead, 'kind' | 'key'>, left: number): string {
  const n = (one: string, many = `${one}s`) => `${fmtNum(left)} more ${left === 1 ? one : many}`;
  switch (a.kind) {
    case 'beast': return `${left > 1 && !MONSTER[a.key]?.regional ? 'up to ' : ''}${n('kill')}`;
    case 'boss': return n('kill');
    case 'res': return a.key.startsWith('warren_') ? n('catch', 'catches') : n('harvest');
    case 'skill': return n('level');
    case 'item': return n('piece');
    default: return n('page');
  }
}
/** The infobox's last row: nothing once the last page is open. */
export function nextFact(h: Pick<ArticleHead, 'kind' | 'key' | 'have' | 'steps'>): Fact[] {
  const next = h.steps.find((s) => s.at > h.have);
  return next ? [{ label: SAY.nextPage, value: leftLine(h, next.at - h.have) }] : [];
}

/** The sentence of a goal given to the player that names this good: where it comes from, in the game's own words. */
export function goalLine(g: Game, id: string): string | null {
  const name = MAT[id].name;
  const done = g.p.goalsDone;
  for (const goal of GOALS) {
    if (!done.includes(goal.id) && !goalOpen(goal, done, g.chunked)) continue;
    const said = goalText(goal, g.chunked).hint.split(/(?<=[.!?]) /).find((s) => s.includes(name));
    if (said) return said;
  }
  return null;
}

/** [Show me the way]: a kind of node, or a station. */
export const wayTo = (what: { node: string } | { station: StationId }): Act => ({ act: 'way', arg: 'node' in what ? `node:${what.node}` : `station:${what.station}`, text: SAY.way });
export const goTo = (r: Recipe): Act => ({ act: 'goto', arg: r.id, text: ACTS.goto });
/** A row that is there only when it says something. */
export const fact = (label: string, value: Fact['value'] | undefined): Fact[] => (value === undefined || value === '' ? [] : [{ label, value }]);

