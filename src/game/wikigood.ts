import { BUFF_LABELS, MAT } from '../data/items';
import { CROP_BY_SEED } from '../data/crops';
import { KILN_BATCH } from '../data/kiln';
import { taughtLine } from '../data/quests';
import type { StationId } from '../data/recipes';
import { SKILL_BY_ID, type SkillId } from '../data/skills';
import { BEFORE_COUNT, COLS, EMPTY, FACTS, HOW, LEAD, linked, MARKET, NONE, OR_MORE, SAY, STUB, TITLES, type GoodFrom, type NextStep } from '../data/wiki/site';
import { HEADINGS, STEPS, isRare } from '../data/wikidefs';
import { PATRON_BY_ID, REP_TIERS, SECRET_TIER } from './contracts';
import type { Game } from './game';
import { countMat } from './inventory';
import { bestAsk, bestBid } from './market';
import { MADE, recipeState, USED } from './recipebook';
import { fellFrom, gotCount } from './spoils';
import { openArticles } from './wiki';
import { costOf, counterOf, marginOf, type Worth } from './wikicost';
import { atLevel, bankedParts, batchOf, catsOf, craftSecs, crumbs, fact, gold, goalLine, goTo, HOW_WORD, inLead, lasting, needs, nextFact, once, outRef, own, plain, priceOf, priceText, refs, secs, soldOf, sourceOf, stationRef, stockOf, times, tradeRef, wayTo, xpText } from './wikikit';
import { AIM_ROWS, CATCH_AHEAD, GROUP_OF, isDraught, isFood, ref, RESOURCE, RESOURCES, WARE_ROWS, type Known, type Resource } from './wikiknown';
import type { Box, Cell, Entry, Fact, Navbox, Page, Ref, Row, Section } from './wikitypes';

/**
 * The page of a good (docs/design/wiki2.md §4.3): the worked example of a kind's builder. A builder is one function of
 * (game, what is known, the entry); a section that has nothing to say is not made; a name of the game's tables that `ref`
 * does not know takes its row with it, a name of the player's own record (`own`) never does.
 */
export function goodPage(g: Game, k: Known, e: Entry): Page {
  const id = e.key;
  const m = MAT[id];
  const uses = usesOf(g, k, id);
  const src = sourcesOfGood(g, k, id);
  const head = openArticles(g).find((h) => h.id === e.id);
  const group = GROUP_OF.get(id) ?? '';

  const sections: Section[] = [];
  const said = src.known ? undefined : goalLine(g, id) ?? SAY.noSource;
  sections.push({
    id: 'from', title: TITLES.from, ...(said && { stub: said }),
    table: { id: 'from', cols: [{ key: 'from', title: COLS.from }, { key: 'how', title: COLS.how }, { key: 'level', title: COLS.level, p: 2 }, { key: 'came', title: COLS.cameToYou, p: 2, none: NONE.came }], rows: src.rows },
  });
  const boxes = waysToMake(g, k, id);
  if (boxes.length) sections.push({ id: 'made', title: TITLES.made, boxes });
  if (uses.length) {
    const cols = [{ key: 'makes', title: COLS.makes }, { key: 'level', title: COLS.level }, { key: 'where', title: COLS.where, p: 2 as const }, { key: 'takes', title: COLS.takes, p: 2 as const }, { key: 'xp', title: COLS.xp, num: true, p: 3 as const }];
    const rows = uses.map((u): Row => ({ id: u.row, cells: [u.out, atLevel(u.skill, u.level), u.where, needs(g, u.inputs), u.xp] }));
    sections.push({ id: 'for', title: TITLES.uses, table: { id: 'for', cols, rows, sort: 'level', first: 10 } });
  } else if (!hasOwnUse(id)) sections.push({ id: 'for', title: TITLES.uses, stub: EMPTY.uses });
  sections.push(tradeSection(g, id));
  const tale = (isRare(id) ? STEPS.rare : STEPS.item).find((s) => s.what === 'tale');
  if (head && tale && head.have >= tale.at) sections.push({ id: 'tale', title: HEADINGS.item.tale!, words: 'tale' });

  const nav = navOf(k, e, group);
  const stub = e.door === 'yours' ? undefined : e.door === 'named' ? STUB.named : stockOf(g, id) > 0 ? SAY.bought : src.next ? STUB.good(src.next) : uses.length ? STUB.good({ how: 'none' }) : SAY.notHad;
  return {
    entry: e,
    crumbs: isFood(id) && e.door !== 'named' ? crumbs(k, 'list.food') : isDraught(id) && e.door !== 'named' ? crumbs(k, 'list.draughts') : crumbs(k, 'list.goods', e.door === 'named' ? undefined : group),
    picture: { kind: 'item', key: id },
    facts: [...infobox(g, e), ...(head ? nextFact(head) : [])],
    lead: src.from.how === 'unknown' && e.door !== 'named' && !uses.length ? SAY.listed(m.name, group) : LEAD.good({ title: m.name, from: src.from, uses: uses.length }),
    desc: m.desc,
    ...(stub && { stub }),
    sections,
    nav,
    see: seeOf(g, k, e, uses, nav),
    cats: catsOf(k, e),
  };
}

/** It does something by itself, or its use is no recipe's: the silence about recipes would mislead. */
const hasOwnUse = (id: string): boolean => {
  const m = MAT[id];
  return !!(m.heal || m.buff || m.edge || m.mend) || ['Snares and bait', 'Tools', 'Gifts', 'Curios', 'The Hollow Stair', 'Motes'].includes(GROUP_OF.get(id) ?? '');
};

// ------------------------------------------------------------------ the infobox

function infobox(g: Game, e: Entry): Fact[] {
  const id = e.key;
  const m = MAT[id];
  const vault = countMat(g.p.stash, id);
  const all = vault + countMat(g.p.inv, id);
  const got = gotCount(g.p, id);
  const steps = isRare(id) ? STEPS.rare : STEPS.item;
  // (an older character was credited no further than the last step: at that count it may have been more)
  const last = steps[steps.length - 1].at;
  return [
    { label: FACTS.tier, value: m.tier },
    ...(m.heal ? fact(FACTS.heals, m.heal) : []),
    ...(m.buff ? [...fact(FACTS.effect, BUFF_LABELS[m.buff.stat].replace('{v}', String(m.buff.value))), ...fact(FACTS.lasts, lasting(m.buff.dur))] : []),
    ...(m.edge ? [...fact(FACTS.effect, SAY.edge(m.edge.value)), ...fact(FACTS.lasts, lasting(m.edge.dur))] : []),
    ...(m.mend ? fact(FACTS.effect, SAY.mends) : []),
    { label: FACTS.price, value: priceText(g, id) },
    { label: FACTS.counter, value: gold(g.matVendorPrice(id)) },
    { label: FACTS.held, value: vault ? `${all} (${SAY.inVault(vault)})` : all },
    ...(got > 0 ? fact(FACTS.had, got === last ? OR_MORE(got) : got) : []),
  ];
}

// ------------------------------------------------------------------ where it comes from

interface Sources {
  rows: Row[];
  /** For the lead, and for the line at the head of a page that is not the reader's yet. */
  from: GoodFrom;
  next?: NextStep;
  /** Something but the Trading Post tells where it comes from. */
  known: boolean;
}

/** The name of a resource in a sentence; one that has the good's own name, as what it is. */
const resInLead = (r: Resource, good: string): string => linked({ id: `res.${r.key}`, text: (r.name === MAT[good].name && SAY.wild[r.word]) || `the ${r.name}` });

/** How often a resource gave its plain good: its harvests without those an aim was worked for. null: none counted. */
export function harvested(g: Game, r: Resource): number | null {
  const all = g.p.felled?.[r.key]?.[0] ?? 0;
  const aimed = AIM_ROWS.reduce((n, a) => n + (g.p.spoils?.[r.key]?.[a.id]?.[0] ?? 0), 0);
  return all > aimed ? all - aimed : null;
}

export function sourcesOfGood(g: Game, k: Known, id: string): Sources {
  const p = g.p;
  const rows: Row[] = [];
  const from: GoodFrom[] = [];
  const next: NextStep[] = [];
  const row = (rid: string, cells: Cell[]) => void rows.push({ id: rid, cells });
  const make = (st: StationId, skill: SkillId, level: number, rid: string, can = true) => {
    const at = stationRef(k, st);
    row(rid, [at, HOW.made, atLevel(skill, level), null]);
    const station = linked({ id: at.id, text: at.text }).replace(/^/, 'the ');
    from.push({ how: 'made', station, trade: SKILL_BY_ID[skill].name, level });
    if (can) next.push({ how: 'make', station: `the ${at.text}`, trade: SKILL_BY_ID[skill].name, level, have: g.level(skill) });
  };

  // one row for a bench: its lowest recipe (the others are under "How it is made")
  const benches = new Set<string>();
  for (const r of [...(MADE.get(id) ?? [])].sort((a, b) => a.level - b.level)) {
    const state = recipeState(g, r);
    if (state === 'hidden' || benches.has(r.station)) continue;
    benches.add(r.station);
    make(r.station, r.skill, r.level, r.id, state !== 'secret');
  }
  const ware = WARE_ROWS.find((w) => w.id === id);
  if (ware && k.entries.has('list.making.kiln')) make('kiln', 'kilncraft', ware.level, `ware.${id}`);

  // what stands in the wild, and what can be worked for there
  const wild = new Map<string, Row>();
  const gathered = (r: Resource, level: number, came: number | null) => {
    const to = ref(k, `res.${r.key}`);
    if (!to || wild.has(r.key)) return;
    const at: Row = { id: to.id, cells: [to, HOW_WORD[r.word], atLevel(r.skill, level), came === null ? null : times(came)] };
    rows.push(at);
    wild.set(r.key, at);
    const by = resInLead(r, id);
    from.push({ how: 'gathered', by });
    next.push({ how: 'gather', from: by.replace(/\[\[[^|]*\|([^\]]*)\]\]/, '$1'), trade: SKILL_BY_ID[r.skill].name, level, have: g.level(r.skill) });
  };
  for (const r of RESOURCES) if (r.yields === id) gathered(r, r.level, harvested(g, r));
  for (const a of AIM_ROWS) {
    const r = RESOURCE[a.node];
    const came = p.spoils?.[a.node]?.[id]?.[0] ?? null;
    if (a.id === id && (came || a.level <= g.level(r.skill) + CATCH_AHEAD)) gathered(r, a.level, came);
  }

  const sold = g.vendorStock().find((s) => s.id === id);
  if (sold) {
    row('counter', [own(k, 'shop.counter', SAY.counter), HOW.sold(gold(sold.price)), '', null]);
    from.push({ how: 'sold', by: SAY.counter });
    next.push({ how: 'buy', from: SAY.counter });
  }
  const croft = id === 'croft_egg' || id === 'hen_feather' ? SAY.coop : id === 'honeycomb' || id === 'beeswax' ? SAY.hive : '';
  if (croft) {
    row('croft', [plain(croft), SAY.collected, '', null]);
    from.push({ how: 'gathered', by: `the ${croft.toLowerCase()}` });
  }

  // the player's own record: what left it, an elite with its kind
  const left = new Map<string, { to: Ref; how: string; n: number }>();
  for (const record of fellFrom(p, id)) {
    const s = sourceOf(record);
    if (!s || wild.has(record)) continue;
    const at = left.get(s.id || record) ?? { to: s.id ? own(k, s.id, s.name) : plain(s.name), how: s.id.startsWith('res.') ? HOW_WORD[RESOURCE[record].word] : HOW.left, n: 0 };
    at.n += p.spoils?.[record]?.[id]?.[0] ?? 0;
    left.set(s.id || record, at);
  }
  for (const [rid, s] of [...left].sort((a, b) => b[1].n - a[1].n)) {
    row(rid, [s.to, s.how, '', s.n ? times(s.n) : BEFORE_COUNT]);
    from.push({ how: 'left', by: rid.startsWith('beast.') || rid.startsWith('res.') ? `the ${linked(s.to)}` : inLead(s.to) });
  }

  const known = rows.length > 0;
  const ask = bestAsk(g.s.market, id);
  row('post', [own(k, 'guide.trading', SAY.post), ask ? HOW.asked(gold(ask.price)) : SAY.noAsk, '', null]);
  return { rows, from: from[0] ?? { how: 'unknown' }, next: next[0], known };
}

/** The boxes of How it is made: every way in sight, by level. */
function waysToMake(g: Game, k: Known, id: string): Box[] {
  const counter = counterOf(g);
  const money = (takes: readonly { id: string; qty: number }[], qty: number): Fact[] => {
    const cost = costOf(g, counter, takes), left = marginOf(g, cost, { id, qty });
    const said = (w: Worth) => (w.short ? SAY.unsold(gold(w.gold!)) : w.old ? SAY.oldPrice(gold(w.gold!)) : gold(w.gold!));
    return [...(cost.gold === null ? [] : fact(COLS.cost, said(cost))), ...(left.gold === null ? [] : fact(COLS.profit, said(left)))];
  };
  const boxes = (MADE.get(id) ?? []).flatMap((r): (Box & { level: number })[] => {
    const state = recipeState(g, r);
    if (state === 'hidden') return [];
    return [{
      id: r.id, level: r.level, title: r.name.includes('_') ? MAT[id].name : r.name,
      facts: [
        { label: COLS.takes, value: needs(g, r.inputs) },
        { label: SAY.gives, value: r.outMat!.qty },
        { label: FACTS.madeAt, value: stationRef(k, r.station) },
        { label: FACTS.level, value: atLevel(r.skill, r.level) },
        ...(state !== 'secret' ? [] : r.quest ? fact(SAY.taught, taughtLine(r.quest)) : fact(SAY.secret, SAY.trust(REP_TIERS[SECRET_TIER].name, PATRON_BY_ID[r.patron!].name))),
        { label: FACTS.xp, value: xpText(g, r.skill, r.level, r.xp) },
        { label: SAY.time, value: secs(craftSecs(g, r)) },
        ...money(r.inputs, r.outMat!.qty),
        { label: '', value: goTo(r) },
      ],
    }];
  });
  const w = WARE_ROWS.find((x) => x.id === id);
  if (w && k.entries.has('list.making.kiln')) {
    boxes.push({
      id: `ware.${id}`, level: w.level, title: MAT[id].name,
      facts: [
        { label: COLS.takes, value: needs(g, bankedParts(w)) },
        { label: SAY.gives, value: KILN_BATCH },
        { label: FACTS.madeAt, value: stationRef(k, 'kiln') },
        { label: FACTS.level, value: atLevel('kilncraft', w.level) },
        { label: FACTS.xp, value: xpText(g, 'kilncraft', w.level, w.xp * KILN_BATCH) },
        ...money(bankedParts(w), KILN_BATCH),
        { label: '', value: SAY.wareNote },
        { label: '', value: wayTo({ station: 'kiln' }) },
      ],
    });
  }
  return boxes.sort((a, b) => a.level - b.level).map(({ level: _, ...box }) => box);
}

// ------------------------------------------------------------------ what it is for

/** One thing a good goes into, that the reader can see. */
export interface Use {
  row: string;
  out: Ref;
  skill: SkillId;
  level: number;
  where: Ref;
  inputs: readonly { id: string; qty: number }[];
  xp: number;
}

/** What a good goes into, the nearest to the player's own level first: recipes, wares, and the bed a seed is for. */
export function usesOf(g: Game, k: Known, id: string): Use[] {
  const uses: Use[] = [];
  for (const r of USED.get(id) ?? []) {
    const out = recipeState(g, r) === 'hidden' ? null : outRef(k, r);
    if (out) uses.push({ row: r.id, out, skill: r.skill, level: r.level, where: stationRef(k, r.station), inputs: r.inputs, xp: r.xp });
  }
  for (const w of WARE_ROWS) {
    const takes = bankedParts(w);
    const out = takes.some((c) => c.id === id) ? ref(k, `item.${w.id}`, { text: batchOf(MAT[w.id].name, KILN_BATCH) }) : null;
    if (out && k.entries.has('list.making.kiln')) uses.push({ row: `ware.${w.id}`, out, skill: 'kilncraft', level: w.level, where: stationRef(k, 'kiln'), inputs: takes, xp: w.xp * KILN_BATCH });
  }
  const crop = CROP_BY_SEED[id];
  const grown = crop && ref(k, `item.${crop.id}`);
  if (grown) uses.push({ row: `item.${crop.id}`, out: grown, skill: 'cultivation', level: crop.level, where: plain(crop.shade ? SAY.shadeBed : SAY.field), inputs: [{ id, qty: 1 }], xp: crop.xp });
  const off = (u: Use) => Math.abs(u.level - g.level(u.skill));
  return uses.sort((a, b) => off(a) - off(b) || b.level - a.level);
}

// ------------------------------------------------------------------ trade, and where to go on

function tradeSection(g: Game, id: string): Section {
  const m = g.s.market;
  const ask = bestAsk(m, id)?.price ?? null;
  const bid = bestBid(m, id)?.price ?? null;
  const sold = soldOf(g, id);
  if (ask === null && bid === null && !sold) return { id: 'trade', title: TITLES.trade, stub: EMPTY.trade };
  const col = (key: string, title: string, none?: string) => ({ key, title, num: true, ...(none && { none }) });
  return { id: 'trade', title: TITLES.trade, table: { id: 'trade', cols: [col('now', MARKET.price, NONE.price), col('ask', MARKET.ask, NONE.ask), col('bid', MARKET.bid, NONE.bid), col('sold', MARKET.hour)], rows: [{ id: 'now', cells: [priceOf(g, id), ask, bid, sold] }] } };
}

/** The good's group at the Trading Post; none for a page behind the door `named`, nor for one alone in its group. */
function navOf(k: Known, e: Entry, group: string): Navbox[] {
  const like = e.door === 'named' ? [] : k.listed.filter((x) => x.cats.includes(`list.goods#${group}`));
  return like.length > 1 ? [{ title: group, rows: [{ label: '', refs: like.map((x) => ({ id: x.id, text: x.title })) }] }] : [];
}

/** How many of See also. */
const SEE = 6;
/** What it is made of, the trades that make or take it, and what it goes into: none that the navbox has. */
function seeOf(g: Game, k: Known, e: Entry, uses: readonly Use[], nav: readonly Navbox[]): Ref[] {
  const made = (MADE.get(e.key) ?? []).filter((r) => recipeState(g, r) !== 'hidden');
  const there = new Set([e.id, ...nav.flatMap((n) => n.rows.flatMap((r) => r.refs.map((x) => x.id)))]);
  const all = refs(
    ...made.flatMap((r) => r.inputs.map((i) => ref(k, `item.${i.id}`))),
    ...made.slice(0, 1).map((r) => tradeRef(k, r.skill)),
    ...uses.slice(0, 1).map((u) => tradeRef(k, u.skill)),
    ...uses.map((u) => (u.out.id ? { id: u.out.id, text: k.entries.get(u.out.id)!.title } : null)),
  );
  return once(all).filter((r) => r.id && !there.has(r.id)).slice(0, SEE);
}
