/**
 * What adventurers do with the item book's goods (data/itembook.ts), by rule and never by name: hunters and gatherers come
 * by them (bookdrops.ts) and sell what they do not want; a maker keeps one row in mind and bids for what it takes; whoever
 * an entry's `wanted` names buys the thing and uses it up as they do the older ones. No dice, nothing saved: everything is
 * worked out from who they are, the hour and the prices.
 */
import { BOOK_AIMS, BOOK_IDS, BOOK_RECIPES, BOOK_TALISMANS, ITEM, ITEMS, PATTERN, type From, type ItemEntry } from '../data/itembook';
import { MAT } from '../data/items';
import { MONSTER, REALM2_MONSTERS } from '../data/monsters';
import { REALM2_REGIONS, type RegionDef, type RegionId } from '../data/realm2';
import { RECIPES, type Recipe } from '../data/recipes';
import { MAX_LEVEL, levelForXp, xpForLevel, type SkillId } from '../data/skills';
import { PATTERN_VALUE } from './bookgear';
import { totalLevel, type AgentState } from './state';

const BOOK: ReadonlySet<string> = new Set(BOOK_IDS);
/** The book's rows: out of the makers' best few (sim.ts knownRecipes), made through `bookReady` only. */
export const BOOK_ROWS: ReadonlySet<Recipe> = new Set(BOOK_RECIPES);
/** The draughts adventurers drink at a hunt's start, whatever they do (sim.ts agentDrinkTonic knows the older kinds by their stat). */
export const BOOK_HUNT_TONICS: ReadonlySet<string> = new Set(ITEMS.filter((e) => e.buff && (e.buff.stat === 'moveSpeed' || e.buff.stat === 'evasion')).map((e) => e.id));
/** What they eat on an outing beside their usual food. */
export const BOOK_DISHES: readonly string[] = ITEMS.filter((e) => e.heal).map((e) => e.id);

// ------------------------------------------------------------------ what is not to be had here
const CLOSED_BOSS = (boss: string) => boss.startsWith('wb_') || boss.startsWith('rift') || boss === 'warden';
const REALM_KIND: ReadonlySet<string> = new Set(REALM2_MONSTERS.map((d) => d.id));
/** Does a beast live in one of these lands: a realm's own kind in the land it is of, an older one in every land of its family. */
function livesIn(beast: string, lands: readonly RegionDef[]): boolean {
  const d = MONSTER[beast];
  return !d || lands.some((r) => (REALM_KIND.has(beast) ? r.id === d.region : r.family === d.zone));
}
/** Is a source open: on the shared realm no rift, colossus or Stair (sim.ts absentGoods), nor a beast of none of its `lands`; in the solo game none of the realm's own kinds. */
function open(f: From, realm: boolean, lands: readonly RegionDef[]): boolean {
  if ('boss' in f) return !realm || !CLOSED_BOSS(f.boss);
  if ('beast' in f) return realm ? livesIn(f.beast, lands) : !REALM_KIND.has(f.beast);
  return true;
}
/** The book's goods nobody can come by here: every way to them is shut, or takes what is (`closed`: older goods that are). */
export function bookShut(realm: boolean, closed: ReadonlySet<string> = new Set(), lands: readonly RegionDef[] = REALM2_REGIONS): ReadonlySet<string> {
  const shut = new Set(BOOK_IDS);
  for (let moved = true; moved; ) {
    moved = false;
    for (const id of shut) {
      const e = ITEM[id];
      const had = !!e.fired || e.from?.some((f) => open(f, realm, lands)) || RECIPES.some((r) => r.outMat?.id === id && r.inputs.every((i) => !shut.has(i.id) && !closed.has(i.id)));
      if (had) (shut.delete(id), (moved = true));
    }
  }
  return shut;
}
const SHUT = [bookShut(false), bookShut(true)] as const;
/**
 * The same for the solo game and the shared realm, worked out once. Every land of the realm counts here, sealed or not:
 * adventurers hunt all their beasts wherever they are, and what they bring trades.
 */
export const shutHere = (realm: boolean): ReadonlySet<string> => SHUT[realm ? 1 : 0];
const UNASKED = new Map<string, ReadonlySet<string>>();
/**
 * What nobody asks a player for here: on the shared realm also what only the beasts of lands still sealed leave, and what
 * is made of it. Read off the realm's own plan at each asking, so a land unsealed is asked of from that moment.
 */
export function notAsked(g: { chunked: boolean; world: object }): ReadonlySet<string> {
  if (!g.chunked) return SHUT[0];
  // (a world that cannot say, a floor of the Stair: the lands open from the first day)
  const plan = (g.world as { big?: { plan: { isWoven(r: RegionId): boolean } } }).big?.plan;
  const lands = REALM2_REGIONS.filter((r) => (plan ? plan.isWoven(r.id) : !r.seal));
  const key = lands.map((r) => r.id).join('');
  let s = UNASKED.get(key);
  if (!s) UNASKED.set(key, (s = bookShut(true, undefined, lands)));
  return s;
}
/** Is a row to be listed here: not one that takes what cannot be had. */
export const rowListed = (r: Recipe, realm: boolean): boolean => !BOOK_ROWS.has(r) || r.inputs.every((i) => !shutHere(realm).has(i.id));

// ------------------------------------------------------------------ makers
/** What they pay at most for all a row takes: this share of what its work is worth to them... */
const PAYS = 0.8;
/** ...and no more a piece than this times its worth. */
const OVER_WORTH = 1.5;
/** Others' standing bids for a good at which nobody adds one. */
const BID_CAP = 24;
/** A maker thinks of something else after so long (seconds): long enough for a rare part to be bid for and come. */
const MIND = 7200;

/** What others bid for draws makers to it: a batch asked for counts as much as all it leaves them, up to so many. */
const ASKED = 6;
/** What holding a row's key counts, and at most how far under its worth the key lies. */
const HELD = 4;
const PLENTY = 2;
/** So many sets of what a row takes are bought at once, where it makes goods and its key is to be had under its worth: a glut gets worked up. */
const SETS = 4;

const fold = (h: number, text: string): number => {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h;
};
const START = 2166136261;
const close = (h: number): number => {
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};
/** The hash of a text. That of several, one after the other as if they were one: `close` of the `fold` of each onto the last's. */
const hash = (text: string): number => close(fold(START, text));
const mix = (h: number): number => {
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
interface Row {
  r: Recipe;
  /** The good that brings a maker to it: the first of the book's it takes, else the first it takes. */
  key: Recipe['inputs'][number];
  /** The worth of all it takes. */
  worth: number;
  /** A pattern's name, or a carving's: no second one while the first is unsold. */
  name?: string;
  /** Its number in a maker's draw. */
  salt: number;
  /** What a maker must have learned for it. */
  xp: number;
  /** A good of the book made of older goods only: many hold those for other work, so more of it waits until theirs is gone. */
  loose?: string;
  /** Its place in RowMemo. */
  at: number;
  /** Its skill's place in ROW_SKILLS. */
  sk: number;
}
const ROW_SKILLS: Recipe['skill'][] = [...new Set(BOOK_RECIPES.map((r) => r.skill))];
/** What the one asked about has learned of each of ROW_SKILLS (filled anew at each asking), and its level (0: not worked out yet). */
const learned = new Float64Array(ROW_SKILLS.length);
const levels = new Uint8Array(ROW_SKILLS.length);
const learn = (a: AgentState): void => {
  for (let i = 0; i < ROW_SKILLS.length; i++) (learned[i] = a.xp[ROW_SKILLS[i]]), (levels[i] = 0);
};
const CARVED: ReadonlyMap<string, string> = new Map(BOOK_TALISMANS.map((t) => [t.id, t.name]));
const rowOf = (r: Recipe, at = -1): Row => ({ r, at, sk: ROW_SKILLS.indexOf(r.skill), xp: xpForLevel(r.level), salt: hash(r.id), key: r.inputs.find((i) => BOOK.has(i.id)) ?? r.inputs[0], worth: r.inputs.reduce((s, i) => s + (MAT[i.id]?.baseValue ?? 0) * i.qty, 0), name: PATTERN[r.id]?.name ?? CARVED.get(r.id), loose: r.outMat && BOOK.has(r.outMat.id) && !r.inputs.some((i) => BOOK.has(i.id)) ? r.outMat.id : undefined });
const ALL: readonly Row[] = BOOK_RECIPES.map((r, i) => rowOf(r, i));
const ROW: ReadonlyMap<Recipe, Row> = new Map(ALL.map((x) => [x.r, x]));
/** The rows of one skill that take one key, by their place in the book, with the least any of them asks: what the bag lacks is asked of it once. */
interface Keyed {
  id: string;
  xp: number;
  qty: number;
  rows: Row[];
}
/** The same for each of ROW_SKILLS, what asks the least learning first. */
const KEYED: readonly (readonly Keyed[])[] = ROW_SKILLS.map((_, sk) => {
  const by = new Map<string, Keyed>();
  for (const x of ALL) {
    if (x.sk !== sk) continue;
    const k = by.get(x.key.id);
    if (!k) by.set(x.key.id, { id: x.key.id, xp: x.xp, qty: x.key.qty, rows: [x] });
    else k.rows.push(x), (k.xp = Math.min(k.xp, x.xp)), (k.qty = Math.min(k.qty, x.key.qty));
  }
  return [...by.values()].sort((x, y) => x.xp - y.xp);
});
const STEADY: ReadonlySet<string> = new Set(BOOK_AIMS.map((x) => x.id));
/** The rows a steady good of the book goes in with nothing rare beside it: bid for by today's rule (kilnfolk.ts aimBids), not kept in mind. */
export const AIM_FED: readonly Recipe[] = BOOK_RECIPES.filter((r) => r.outMat && r.inputs.some((i) => STEADY.has(i.id)) && r.inputs.every((i) => STEADY.has(i.id) || !BOOK.has(i.id)));
const PIECES: readonly Row[] = ALL.filter((x) => x.r.outGear);
const MADE: readonly Row[] = ALL.filter((x) => x.r.outMat && !AIM_FED.includes(x.r));

/** What a row's work is worth to who makes it: a pattern's or a carving's by its goods (bookgear.ts), a good's by its price. */
const valueOf = (x: Row, price: (mat: string) => number): number => (x.r.outMat ? price(x.r.outMat.id) * x.r.outMat.qty : PATTERN_VALUE * x.worth);
/**
 * What it costs them: the book's goods at their price, older ones too, but at no more than half over their worth (they mostly
 * make those, and one dear day of bars must not stop a row for good), and at their worth where the piece is a pattern.
 */
function costOf(x: Row, price: (mat: string) => number): number {
  let cost = 0;
  for (const i of x.r.inputs) {
    const worth = MAT[i.id].baseValue;
    cost += (BOOK.has(i.id) ? price(i.id) : x.name ? worth : Math.min(price(i.id), OVER_WORTH * worth)) * i.qty;
  }
  return cost;
}

/** What each row costs and brings, worked out once for all who ask while the prices given stay the same (sim.ts bookAt); NaN: not yet. */
export interface RowMemo {
  cost: Float64Array;
  value: Float64Array;
  /** How far under its worth the row's key lies (0 to 2). */
  plenty: Float64Array;
  /** The rows that take something not to be had here, by `shut` and `absent`. */
  closed: Uint8Array;
  shut?: ReadonlySet<string>;
  absent?: ReadonlySet<string>;
}
const unknown = () => new Float64Array(ALL.length).fill(NaN);
export const rowMemo = (): RowMemo => ({ cost: unknown(), value: unknown(), plenty: unknown(), closed: new Uint8Array(ALL.length) });
export function forget(m: RowMemo): void {
  m.cost.fill(NaN);
  m.value.fill(NaN);
  m.plenty.fill(NaN);
}

/**
 * The row a maker has in mind for two hours: gear two times in three. Of what they can make and what leaves them a fifth,
 * one drawn by their own hash, each with a chance as great as its weight: more the more it leaves, the more others bid for
 * it, the more its key lies about unsold, most of all what they hold the key of, and less the further it is under their
 * skill (a master does not cut whistles). So makers spread over the rows, and what is asked for is made. `absent`: the older goods not to be had here
 * (sim.ts absentGoods); `offer`: what a good sells for now, the best bid for it if that is more; `bidQty`: the bids standing; `unsold`: is a piece of theirs of that name still on the board, or that good on the book?
 */
export function bookMind(
  a: AgentState,
  now: number,
  realm: boolean,
  mason: boolean,
  price: (mat: string) => number,
  offer: (mat: string) => number = price,
  bidQty: (mat: string) => number = () => 0,
  unsold: (name: string) => boolean = () => false,
  absent?: ReadonlySet<string>,
  memo: RowMemo = rowMemo(),
): Recipe | undefined {
  if (!ALL.length) return undefined;
  const me = hash(a.id);
  const turn = Math.floor(now / MIND + (me % 97) / 97);
  const mine = Math.imul(me ^ turn, 0x9e3779b1);
  const rows = turn % 3 === 0 || !PIECES.length ? MADE : PIECES;
  const shut = shutHere(realm);
  if (memo.shut !== shut || memo.absent !== absent) {
    (memo.shut = shut), (memo.absent = absent);
    for (const x of ALL) memo.closed[x.at] = x.r.inputs.some((i) => shut.has(i.id) || absent?.has(i.id)) ? 1 : 0;
  }
  learn(a);
  let best: Row | undefined;
  let least = Infinity;
  for (const x of rows) {
    const { r } = x;
    if (!(learned[x.sk] >= x.xp) || (r.skill === 'stonewright' && !mason) || memo.closed[x.at]) continue;
    let cost = memo.cost[x.at];
    if (cost !== cost) memo.cost[x.at] = cost = costOf(x, price);
    let value = memo.value[x.at];
    if (value !== value) memo.value[x.at] = value = valueOf(x, offer);
    const share = cost / Math.max(1, value);
    if (share > PAYS) continue;
    const near = r.level / (levels[x.sk] ||= levelForXp(learned[x.sk]));
    // (the first to come of so many clocks, each as quick as its weight: a true draw. The greatest of weight times a die is
    // none: among thirty rows the light ones never won, and what they take never sold)
    const die = -Math.log((mix(mine ^ x.salt) + 1) / 4294967297);
    // (perf: the bag and the bids are looked at only for a row that would be the one with the most each can count)
    if (die / ((1 + PAYS - share + (r.outMat ? ASKED : 0) + HELD + PLENTY) * near * near) >= least) continue;
    const asked = r.outMat ? Math.min(ASKED, bidQty(r.outMat.id) / r.outMat.qty) : 0;
    const held = a.bag[x.key.id] >= x.key.qty ? HELD : 0;
    let plenty = memo.plenty[x.at];
    if (plenty !== plenty) memo.plenty[x.at] = plenty = BOOK.has(x.key.id) ? PLENTY * Math.max(0, 1 - price(x.key.id) / MAT[x.key.id].baseValue) : 0;
    const v = die / ((1 + PAYS - share + asked + held + plenty) * near * near);
    // (the board is looked over last, and only for a row that would be the one)
    if (v < least && !(x.name && unsold(x.name)) && !(x.loose && left(a, x, unsold))) (best = x), (least = v);
  }
  return best?.r;
}

/** What a maker bids for the row they have in mind, onto the maps Sim.tradeAtPost is filling: one set of what it takes. */
export function bookBids(
  a: AgentState,
  mind: Recipe | undefined,
  needs: Record<string, number>,
  priceCap: Record<string, number>,
  offer: (mat: string) => number,
  bidQty: (mat: string) => number,
): void {
  if (!mind) return;
  const x = ROW.get(mind) ?? rowOf(mind);
  const pay = PAYS * valueOf(x, offer);
  const sets = mind.outMat && BOOK.has(x.key.id) && offer(x.key.id) < 0.9 * MAT[x.key.id].baseValue ? SETS : 1;
  for (const i of mind.inputs) {
    const all = i.qty * sets;
    const held = Math.min(all, a.bag[i.id] ?? 0);
    const want = BOOK.has(i.id) && held < all && bidQty(i.id) >= BID_CAP ? held : all;
    if (want <= 0) continue;
    needs[i.id] = Math.max(needs[i.id] ?? 0, want);
    // (an older good is bought as they always buy it: no cap of the book's on it)
    if (BOOK.has(i.id)) priceCap[i.id] = Math.max(priceCap[i.id] ?? 0, Math.min((pay * MAT[i.id].baseValue) / x.worth, OVER_WORTH * MAT[i.id].baseValue));
  }
}

/** Have they a batch of a loose row's good left, in the bag or on the book? */
const left = (a: AgentState, x: Row, unsold: (id: string) => boolean): boolean => a.bag[x.loose!] >= x.r.outMat!.qty || unsold(x.loose!);
const believed = (a: AgentState, mat: string): number => a.beliefs[mat] ?? MAT[mat].baseValue;
/**
 * A row of the book they hold everything for, at its level: gear first (they bought for it), else the one that leaves the
 * most, when it leaves anything; no more of a loose good while theirs is unsold. Asked at every pick of a recipe: one look in the bag a row, and more only where the key is held.
 */
export function bookReady(a: AgentState, unsold?: (a: AgentState, name: string) => boolean): Recipe | undefined {
  const { bag } = a;
  let best: Row | undefined;
  let most = 0;
  for (let sk = 0; sk < KEYED.length; sk++) {
    const xp = a.xp[ROW_SKILLS[sk]];
    const ks = KEYED[sk];
    for (let i = 0; i < ks.length && xp >= ks[i].xp; i++) {
      const k = ks[i];
      const has = bag[k.id];
      if (!(has >= k.qty)) continue;
      for (const x of k.rows) {
        const { r } = x;
        if (!(xp >= x.xp) || !(has >= x.key.qty) || (best?.r.outGear && !r.outGear)) continue;
        if (!r.inputs.every((i) => a.bag[i.id] >= i.qty)) continue;
        const price = (mat: string) => believed(a, mat);
        const gain = valueOf(x, price) - costOf(x, price);
        // (of two that leave as much, the first of the book)
        if (!(gain > 0) || !(gain > most || (r.outGear && !best?.r.outGear) || (gain === most && x.at < best!.at)) || (x.name && unsold?.(a, x.name))) continue;
        if (x.loose && left(a, x, (id) => !!unsold?.(a, id))) continue;
        (best = x), (most = gain);
      }
    }
  }
  return best?.r;
}

// ------------------------------------------------------------------ who uses what
const WHO: Record<NonNullable<NonNullable<ItemEntry['wanted']>['who']>[number], readonly AgentState['personality'][]> = {
  fighters: ['grinder', 'hunter', 'casual'],
  hunters: ['hunter'],
  casuals: ['casual'],
  gatherers: ['gatherer', 'casual'],
  makers: ['crafter', 'merchant'],
};
const WANTED = ITEMS.flatMap((e) => (e.wanted ? [{ id: e.id, w: e.wanted, who: e.wanted.who && new Set(e.wanted.who.flatMap((k) => WHO[k])) }] : []));
/** One of them as it is asked over and over: its lines flat, defaults filled in. */
interface Want {
  id: string;
  purse: number;
  /** Its skill's place in WANT_SKILLS (-1: the total level), and its levels as what must be learned: from `lo`, under `hi` (of the total: from `lo` to `hi`). */
  sk: number;
  lo: number;
  hi: number;
  oneIn: number;
  keep: number;
  /** The most they pay. */
  cap: number;
  instead?: string;
}
const WANT_SKILLS = [...new Set(WANTED.flatMap((e) => (e.w.skill === 'total' ? [] : [e.w.skill])))];
/** What the one asked about has learned of each of WANT_SKILLS (filled anew at each asking). */
const wantXp = new Float64Array(WANT_SKILLS.length);
const flat = ({ id, w }: (typeof WANTED)[number]): Want => {
  const total = w.skill === 'total';
  const hi = total ? w.to ?? Infinity : (w.to ?? MAX_LEVEL) < MAX_LEVEL ? xpForLevel(w.to! + 1) : Infinity;
  return { id, purse: w.purse, sk: total ? -1 : WANT_SKILLS.indexOf(w.skill as SkillId), lo: total ? w.from : xpForLevel(w.from), hi, oneIn: w.oneIn ?? 0, keep: w.keep ?? 1, cap: OVER_WORTH * MAT[id].baseValue, instead: w.instead };
};
/** The same by who asks, without what cannot be had here: the solo game's, and the shared realm's (like SHUT, the same for good). */
const WANTED_BY = [new Map<AgentState['personality'], readonly Want[]>(), new Map<AgentState['personality'], readonly Want[]>()] as const;
function wantedBy(p: AgentState['personality'], realm: boolean): readonly Want[] {
  const by = WANTED_BY[realm ? 1 : 0];
  let l = by.get(p);
  if (!l) by.set(p, (l = WANTED.filter((e) => (!e.who || e.who.has(p)) && !shutHere(realm).has(e.id)).map(flat)));
  return l;
}

/** What an adventurer buys of the book to use, onto the same maps: when one is on sale, or their purse is five times its price. */
export function bookWants(
  a: AgentState,
  now: number,
  realm: boolean,
  needs: Record<string, number>,
  priceCap: Record<string, number>,
  onSale: (mat: string) => boolean,
  bidQty: (mat: string) => number,
  ownQty: (mat: string) => number,
): void {
  const { gold, bag } = a;
  for (let i = 0; i < WANT_SKILLS.length; i++) wantXp[i] = a.xp[WANT_SKILLS[i]];
  let total = -1;
  const me = fold(START, a.id);
  const tens = String(Math.floor(now / 600));
  for (const e of wantedBy(a.personality, realm)) {
    if (gold < e.purse) continue;
    if (e.sk < 0) {
      if (total < 0) total = totalLevel(a.xp);
      if (total < e.lo || total > e.hi) continue;
    } else {
      const xp = wantXp[e.sk];
      if (!(xp >= e.lo && xp < e.hi)) continue;
    }
    const { id, keep } = e;
    if (e.oneIn && close(fold(fold(me, id), tens)) % e.oneIn) continue;
    const held = Math.min(keep, bag[id] ?? 0);
    // (what they bid for already still stands: not a second time. It is looked at first: the book is asked only by who would bid more)
    const more = held === keep ? 0 : keep - ownQty(id);
    const want = more > held && (onSale(id) || (gold >= 5 * believed(a, id) && bidQty(id) < BID_CAP)) ? more : held;
    if (want <= 0) continue;
    needs[id] = Math.max(needs[id] ?? 0, want);
    priceCap[id] = e.cap;
    if (e.instead) delete needs[e.instead];
  }
}
