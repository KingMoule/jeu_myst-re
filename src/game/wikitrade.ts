import { PLOT_UNLOCKS } from '../data/crops';
import { MAT } from '../data/items';
import { KILN_BATCH } from '../data/kiln';
import { PLAYER_RECIPES, type StationId } from '../data/recipes';
import { levelProgress, MAX_LEVEL, SKILL_BY_ID, SKILLS, xpForLevel, type SkillId } from '../data/skills';
import { SNARE_UNLOCKS, TRAP_TIERS } from '../data/trapping';
import { COLS, EACH_LEVEL, EACH_LEVEL_OF, EMPTY, FACTS, LEAD, LISTS, NOTES, OR_MORE, SAY, STUB, TITLES, TRADE_AT, TRADE_BEGIN, type EachLevel } from '../data/wiki/site';
import { HEADINGS, STEPS, isRare } from '../data/wikidefs';
import { ENCHANT_OP, ENCHANT_OPS } from './enchanting';
import { ABILITIES, type Game } from './game';
import { setCurios } from './lore';
import { AHEAD, craftKind, recipeState } from './recipebook';
import { gotCount } from './spoils';
import { openArticles, type ArticleHead } from './wiki';
import { batchOf, catsOf, crumbs, fact, nextFact, once, outRef, own, plain, refs, stationRef, tradeRef } from './wikikit';
import { AIM_ROWS, ref, RESOURCE, RESOURCES, stationList, visibleRows, WARE_ROWS, type Known } from './wikiknown';
import type { Entry, Fact, Navbox, Page, Ref, Row, Section } from './wikitypes';

/**
 * The page of a trade (docs/design/wiki2.md §4.5): where the reader stands, what each level opens, what it feeds and what
 * they have had of its goods.
 */
export function tradePage(g: Game, k: Known, e: Entry): Page {
  const s = e.key as SkillId;
  const lvl = g.level(s);
  const head = openArticles(g).find((h) => h.id === e.id);
  const recipes = visibleRows(g);
  const mine = recipes.filter((r) => r.skill === s);
  const stations = [...new Set([...mine.map((r) => r.station), ...(waresOf(s).length ? (['kiln'] as const) : [])])];
  const open = openings(g, k, s, lvl);
  const fed = feedsOf(k, s, open, recipes);

  const sections: Section[] = [levelsSection(g, s, lvl, open), ...written(head, 'signs')];
  if (fed.length) {
    const cols = [{ key: 'trade', title: SAY.feedTrade }, { key: 'with', title: SAY.feedWith }];
    const rows = fed.map((f): Row => ({ id: f.skill, cells: [tradeRef(k, f.skill), f.goods.slice(0, WITH)] }));
    sections.push({ id: 'feeds', title: TITLES.feeds, table: { id: 'feeds', cols, rows } });
  }
  const works = worksOf(g, k, s);
  if (works.length) {
    const cols = [{ key: 'good', title: COLS.good }, { key: 'had', title: COLS.had, num: true }];
    sections.push({ id: 'works', title: TITLES.works, table: { id: 'works', cols, rows: works, first: 10 } });
  } else if (CRAFTS.has(s)) sections.push({ id: 'works', title: TITLES.works, stub: EMPTY.works });
  sections.push(...written(head, 'life'), ...written(head, 'tale'), ...written(head, 'truth'));

  return {
    entry: e,
    crumbs: crumbs(k, 'list.trades'),
    picture: { kind: 'skill', key: s },
    facts: [...infobox(g, k, s, lvl, mine, stations), ...(head ? nextFact(head) : [])],
    lead: LEAD.trade({ title: e.title, at: TRADE_AT[s], level: lvl }),
    desc: SKILL_BY_ID[s].desc,
    ...(!g.p.xp[s] && { stub: STUB.trade({ do: TRADE_BEGIN[s] }) }),
    sections,
    nav: navOf(k),
    see: seeOf(k, s, stations, fed),
    cats: catsOf(k, e),
  };
}

/** The trades with recipes at a bench. */
const CRAFTS: ReadonlySet<SkillId> = new Set(PLAYER_RECIPES.map((r) => r.skill));
/** So many goods of one trade that another is told to take. */
const WITH = 6;
/** The Kiln's wares are Kilncraft's recipes, where the page says what it makes and where. */
const waresOf = (s: SkillId) => (s === 'kilncraft' ? WARE_ROWS : []);

// ------------------------------------------------------------------ the infobox

function infobox(g: Game, k: Known, s: SkillId, lvl: number, mine: ReturnType<typeof visibleRows>, stations: readonly StationId[]): Fact[] {
  const { cur, need } = levelProgress(g.p.xp[s] ?? 0);
  const at = stations.map((st) => stationRef(k, st));
  const wares = waresOf(s);
  const makes = CRAFTS.has(s) || wares.length > 0;
  let best: Ref | null = null;
  if (wares.length) {
    // (the wares stand by level: the last that is known is the highest)
    for (const w of wares) if (w.level <= lvl) best = told(k, w.id) ?? best;
  } else if (CRAFTS.has(s)) {
    for (const r of mine.filter((x) => recipeState(g, x) === 'open').sort((a, b) => b.level - a.level)) if ((best = outRef(k, r))) break;
  } else {
    // (by level within a trade: the last that is known is the highest)
    for (const r of RESOURCES) if (r.skill === s && r.level <= lvl) best = ref(k, `res.${r.key}`) ?? best;
  }
  return [
    { label: FACTS.yourLevel, value: lvl },
    ...(lvl < MAX_LEVEL ? [{ label: FACTS.toNext, value: Math.ceil(need - cur) }] : []),
    ...fact(COLS.where, at.length > 1 ? at : at[0]),
    ...fact(makes ? FACTS.bestMake : FACTS.bestWork, best ?? undefined),
  ];
}

// ------------------------------------------------------------------ what each level opens

/** One thing a level of the trade brings; `good`: what it makes or gathers. */
interface Opening {
  level: number;
  kind: string;
  to: Ref;
  good?: string;
}

/** A good to be said to come of this trade: never one that only a recipe has named (§3.1). */
const told = (k: Known, id: string, qty = 1): Ref | null => (k.entries.get(`item.${id}`)?.door === 'named' ? null : ref(k, `item.${id}`, qty > 1 ? { text: batchOf(MAT[id].name, qty) } : {}));

/** Everything the trade opens up to AHEAD levels past the reader's, by level and then by where it comes from. */
function openings(g: Game, k: Known, s: SkillId, lvl: number): Opening[] {
  const out: Opening[] = [];
  const put = (level: number, to: Ref | null, kind: string, good?: string) => {
    if (to && level <= lvl + AHEAD) out.push({ level, kind, to, ...(good && { good }) });
  };
  for (const r of visibleRows(g)) if (r.skill === s) put(r.level, outRef(k, r), craftKind(r), r.outMat?.id);
  for (const r of RESOURCES) if (r.skill === s) put(r.level, ref(k, `res.${r.key}`), SAY.kinds.work, r.yields);
  for (const a of AIM_ROWS) if (RESOURCE[a.node].skill === s) put(a.level, told(k, a.id), SAY.kinds.work, a.id);
  if (s === 'kilncraft') for (const w of WARE_ROWS) put(w.level, told(k, w.id, KILN_BATCH), SAY.kinds.work, w.id);
  // (a row for each level that brings more of them, with how many there are from then on)
  const room = (unlocks: readonly number[], say: (n: number) => string) => {
    for (const level of new Set(unlocks)) if (level > 1) put(level, plain(say(unlocks.filter((u) => u <= level).length)), SAY.kinds.more);
  };
  if (s === 'cultivation') room(PLOT_UNLOCKS, SAY.plots);
  if (s === 'trapping') room(SNARE_UNLOCKS, SAY.snares);
  if (s === 'combat') for (const a of ABILITIES) put(a.level, plain(a.name), SAY.kinds.technique);
  if (s === 'enchanting') for (const o of ENCHANT_OPS) put(o.level, plain(o.name), SAY.kinds.rune);
  return out.sort((a, b) => a.level - b.level);
}

const EACH: Readonly<Record<EachLevel, () => string>> = {
  combat: () => EACH_LEVEL.combat(12, 2),
  gather: EACH_LEVEL.gather,
  make: EACH_LEVEL.make,
  gear: () => EACH_LEVEL.gear(2),
  grow: EACH_LEVEL.grow,
  snare: EACH_LEVEL.snare,
  enchant: () => EACH_LEVEL.enchant(ENCHANT_OP.ascend.level),
};

/** So many rows below the reader's level that stay in sight. */
const BEHIND = 3;

/** One row for a level and a kind, with the rule at the reader's own level after the last that is open, and how far the rest are. */
function levelsSection(g: Game, s: SkillId, lvl: number, open: readonly Opening[]): Section {
  const lines = new Map<string, { level: number; kind: string; to: Ref[] }>();
  for (const o of open) {
    const key = `${o.level} ${o.kind}`;
    const line = lines.get(key) ?? { level: o.level, kind: o.kind, to: [] };
    // (two recipes that read the same at one level are one link)
    if (!o.to.id || !line.to.some((x) => x.id === o.to.id && x.row === o.to.row && x.text === o.to.text)) line.to.push(o.to);
    lines.set(key, line);
  }
  const rows: Row[] = [];
  let n = 0;
  let last = 0;
  for (const line of lines.values()) {
    n = line.level === last ? n + 1 : 0;
    last = line.level;
    rows.push({ id: `${line.level}.${n}`, cells: [line.level, line.to, line.kind, line.level > lvl ? Math.ceil(xpForLevel(line.level) - (g.p.xp[s] ?? 0)) : ''] });
  }
  const passed = rows.filter((r) => (r.cells[0] as number) < lvl).length;
  const mine = rows.filter((r) => (r.cells[0] as number) <= lvl).length;
  rows.splice(mine, 0, { id: 'you', lit: true, cells: [lvl, NOTES.you(lvl), '', ''] });
  const cols = [{ key: 'level', title: COLS.level, num: true }, { key: 'opens', title: COLS.opens }, { key: 'kind', title: COLS.kind, p: 2 as const }, { key: 'away', title: COLS.away, num: true }];
  const behind = passed - BEHIND;
  return { id: 'levels', title: TITLES.opens, text: EACH_LEVEL_OF[s].map((x) => EACH[x]()).join('\n'), table: { id: 'levels', cols, rows, ...(behind > 1 && { behind }), note: SAY.onward(AHEAD) } };
}

// ------------------------------------------------------------------ what it feeds, and the reader's own works

interface Fed {
  skill: SkillId;
  goods: Ref[];
}

/** The other trades whose recipes in sight take what this one makes or gathers, the most goods first. */
function feedsOf(k: Known, s: SkillId, open: readonly Opening[], recipes: ReturnType<typeof visibleRows>): Fed[] {
  const made = [...new Set(open.flatMap((o) => o.good ?? []))];
  return SKILLS.filter((t) => t.id !== s)
    .map((t): Fed => {
      const takes = new Set(recipes.flatMap((r) => (r.skill === t.id ? r.inputs.map((i) => i.id) : [])));
      return { skill: t.id, goods: refs(...made.filter((id) => takes.has(id)).map((id) => told(k, id))) };
    })
    .filter((f) => f.goods.length)
    .sort((a, b) => b.goods.length - a.goods.length);
}

/** The goods of the trade the reader has had, the most first, then the curios of its set that are found. */
function worksOf(g: Game, k: Known, s: SkillId): Row[] {
  const goods = new Set<string>([
    ...PLAYER_RECIPES.flatMap((r) => (r.skill === s && r.outMat ? [r.outMat.id] : [])),
    ...(s === 'kilncraft' ? WARE_ROWS.map((w) => w.id) : []),
    // (and whatever its resources have turned up beside their own good)
    ...RESOURCES.flatMap((r) => (r.skill === s ? [r.yields, ...Object.keys(g.p.spoils?.[r.key] ?? {})] : [])),
    ...AIM_ROWS.flatMap((a) => (RESOURCE[a.node].skill === s ? [a.id] : [])),
    ...(s === 'trapping' ? TRAP_TIERS.map((t) => t.rareGood) : []),
  ]);
  const found = g.p.lore?.found ?? [];
  const curios = setCurios(s).filter((c) => found.includes(c));
  for (const c of curios) goods.delete(c); // (named after the rest)
  const row = (id: string, had: string | number): Row => ({ id, cells: [own(k, `item.${id}`, MAT[id].name), had] });
  const had = [...goods]
    .filter((id) => Object.hasOwn(MAT, id) && gotCount(g.p, id) > 0)
    .sort((a, b) => gotCount(g.p, b) - gotCount(g.p, a))
    .map((id) => {
      // (an older character was credited no further than the last step: at that count it may have been more)
      const n = gotCount(g.p, id);
      const steps = isRare(id) ? STEPS.rare : STEPS.item;
      return row(id, n === steps[steps.length - 1].at ? OR_MORE(n) : n);
    });
  return [...had, ...curios.map((id) => row(id, ''))];
}

// ------------------------------------------------------------------ Pell's sections, and where to go on

/** One of Pell's, once its step is reached. */
function written(head: ArticleHead | undefined, sec: 'signs' | 'life' | 'tale' | 'truth'): Section[] {
  const step = STEPS.skill.find((x) => x.what === sec);
  return head && step && head.have >= step.at ? [{ id: sec, title: HEADINGS.skill[sec]!, words: sec }] : [];
}

/** The sixteen trades: those of the wild, Combat on its own, those of the benches. */
function navOf(k: Known): Navbox[] {
  const row = (label: string, kind: (typeof SKILLS)[number]['kind']) => ({ label, refs: refs(...SKILLS.filter((t) => t.kind === kind).map((t) => ref(k, `skill.${t.id}`))) });
  return [{
    title: LISTS.trades.name,
    rows: [row('Gathering', 'gathering'), row('', 'combat'), row('Making', 'crafting')],
  }];
}

/** The list of what it works, its benches, and the first two trades it feeds. */
function seeOf(k: Known, s: SkillId, stations: readonly StationId[], fed: readonly Fed[]): Ref[] {
  const wild = RESOURCES.find((r) => r.skill === s)?.list;
  return once(refs(
    wild ? ref(k, wild) : null,
    ...stations.map((st) => ref(k, stationList(st))),
    ...fed.slice(0, 2).map((f) => ref(k, `skill.${f.skill}`)),
  )).slice(0, 6);
}
