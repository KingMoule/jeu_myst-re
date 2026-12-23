// The gate wardens, Kit Arley and Mother Ressa (docs/design/town/people.md §2, §6): what is out there, where a good is
// found, what is in the pot. Ticket P4. The worked example of an answer, with its tests, is `linus` in trade.ts.
// Where beasts and grounds are, and the order of their rows, comes from the server (`townWire`: `beasts`, `haunts`, `grounds`);
// how far they are from the player, from the page's road guide, which keeps its answers while the player stands (`roadTo`). All three rows' lists are shared with the slates of
// the Contract Board (ticket U5), which show them whole.
import { BOONS, MAT, NODE_DEFS } from '../../data/items';
import { MONSTER } from '../../data/monsters';
import { PLAYER_RECIPES } from '../../data/recipes';
import { NODE_AIMS } from '../../data/aims';
import { SKILLS } from '../../data/skills';
import type { FactsOf } from '../../data/townlines';
import { POT_BOON, POT_TAKES } from '../../data/townsfolk';
import { fmtDuration } from '../../core/util';
import { mine } from '../actor';
import { aimNode } from '../aims';
import { campBackAt, campKind } from '../camps';
import { playerKnowsRecipe, qtyName } from '../contracts';
import type { Game } from '../game';
import { countMat } from '../inventory';
import { realmDay, untilNextDay } from '../ruins';
import { BOWL, POT_FULL, ROWS_MAX, bowlsIn, compass, farWord, townWire, type BeastState, type CardRow, type GroundRow, type HauntRow, type SeatAnswer } from '../townkit';
import { atGoal, beginner } from './common';
import type { Camp } from '../world';
import { TOO_STRONG, goalGoods, goalNeed, hourFacts, keptBack, levelText, markFacts, markRow, newsOf, questFacts, roadTo, tooStrong, wantedOf, wantsOf, wayText } from './common';
import { withCompany } from './company';
import { parcelCards, parcelFacts, tallyFacts, tallyRow } from './tasks';

/** A row of the wardens' slate: a chip with a word goes beside it. */
export interface BeastRowModel extends CardRow {
  state: BeastState;
}

/**
 * Every named beast of `townWire(g).beasts` that has an entry in `haunts` [x, y, level, road], as rows. Order: up and
 * within 5 levels of the player's Combat level, then due back, then the other ones up, then fallen; nearest by road first
 * inside each (a tie: by id). id `beast:<id>`, icon '💀', text its title (`MONSTER[id].regional!.title`; an id this build does
 * not know is passed over), sub `<levelText(level)> · <wayText(g, x, y, road)>`, act `pinAct` below. A fallen one: no act,
 * sub `<levelText(level)> · Down for now.` **No time is ever given, in any field.** More than 5 levels over the player:
 * `danger`, the button as before.
 */
export function beastRows(g: Game): BeastRowModel[] {
  return sighted(g).map(({ id, state, title, haunt: [x, y, level, road] }) => {
    const row: BeastRowModel = { id: `beast:${id}`, icon: '💀', text: title, sub: `${levelText(level)} · ${state ? wayText(g, x, y, road) : 'Down for now.'}`, state };
    if (state) row.act = pinAct(g, x, y, title, level, level);
    if (tooStrong(g, level)) row.danger = TOO_STRONG;
    return row;
  });
}

/** The named beasts the town knows a haunt of, in the slate's order. (Who would come for them: realm/band.ts.) */
export function sighted(g: Game): { id: string; state: BeastState; title: string; haunt: HauntRow }[] {
  const { beasts, haunts } = townWire(g);
  const combat = g.level('combat');
  const out: { id: string; state: BeastState; title: string; haunt: HauntRow; rank: number }[] = [];
  for (const [id, state] of beasts) {
    const title = MONSTER[id]?.regional?.title;
    const haunt = haunts?.[id];
    if (!title || !haunt) continue;
    const rank = state === 1 ? (Math.abs(haunt[2] - combat) <= 5 ? 0 : 2) : state === 2 ? 1 : 3;
    out.push({ id, state, title, haunt, rank });
  }
  return out.sort((a, b) => a.rank - b.rank || a.haunt[3] - b.haunt[3] || (a.id < b.id ? -1 : 1));
}

/**
 * The wardens. Rows: `tallyRow`, then `beastRows` without the fallen, and whoever would come (`withCompany`), three in all
 * (the chip's word is the card's to add, from `state`).
 * Facts (`FactsOf<'gate_wardens'>`): `danger` { beast } when the first row (up or due back) is marked too strong; else `up`
 * { beast, dir: compass(...) from the player, far: farWord(roadTo) } when the first row is up; `due` { beast } for the first one due back; `clear` {} when the wire names beasts and none is up or due back;
 * `mine` { beast } when the newest `beast` news row (`newsOf`) has the player's name in `who`; `camp` { camp: campKind(c).name }
 * for the camp of `g.world.awakeCamps?.()` nearest to the player, 120 tiles away at most, with `campBackAt(g.s, c.i) <= now`.
 * A beginner: no row, `danger` or `due` of a beast too strong, no `camp`; `fair` {} when no beast's row is left.
 * Then `markFacts` of the gate (`gateBroken`, `gateWorn`, `gateMending`, `gateWhole`, mine: `mendMine`) and of the lamps
 * (`lampsWorn`, `lampsMending`, `lampsWhole`, mine: `mendMine`), `tallyFacts` and `hourFacts`. `mark`: `markRow(g, 'lamps')`.
 */
export function wardens(g: Game, now: number): SeatAnswer {
  const tally = tallyRow(g, now);
  // a beginner hears of what they can fight, and of nothing else: no beast too strong, no warning
  const starting = beginner(g);
  const rowed = beastRows(g).filter((r) => r.state !== 0 && !(starting && r.danger));
  const rows = withCompany(g, tally, rowed);
  const facts: FactsOf<'gate_wardens'> = {};
  if (starting && !rowed.length) facts.fair = {};
  const all = sighted(g).filter((b) => !starting || !tooStrong(g, b.haunt[2]));
  // (the slate's first row and the first of these are the same: the fallen come last)
  const first = all[0];
  if (first?.state) {
    const [x, y, level, road] = first.haunt;
    // nobody is sent to die: the warning takes the place of the call
    if (tooStrong(g, level)) facts.danger = { beast: first.title };
    else if (first.state === 1) facts.up = { beast: first.title, dir: compass(x - g.p.x, y - g.p.y), far: farWord(roadTo(g, x, y, road)) };
  }
  const due = all.find((b) => b.state === 2);
  if (due) facts.due = { beast: due.title };
  const { beasts } = townWire(g);
  if (beasts.length && beasts.every(([, state]) => state === 0)) facts.clear = {};
  const fell = newsOf(g, now, (r) => r.kind === 'beast')[0];
  if (fell?.who.includes(g.p.name)) facts.mine = { beast: fell.what };
  let held: Camp | undefined;
  let near = 120;
  for (const c of g.world.awakeCamps?.() ?? []) {
    const d = Math.hypot(c.x + 0.5 - g.p.x, c.y + 0.5 - g.p.y);
    if (d > near || campBackAt(g.s, c.i) > now) continue;
    held = c;
    near = d;
  }
  if (held && !starting) facts.camp = { camp: campKind(held).name };
  const gate = markFacts(g, 'gate', now, { broken: 'gateBroken', worn: 'gateWorn', mending: 'gateMending', sound: 'gateWhole', mine: 'mendMine' });
  const lamps = markFacts(g, 'lamps', now, { worn: 'lampsWorn', mending: 'lampsMending', sound: 'lampsWhole', mine: 'mendMine' });
  return { rows, mark: markRow(g, 'lamps'), facts: { ...facts, ...gate, ...lamps, ...tallyFacts(g, now), ...hourFacts(g, now), ...questFacts(g, 'gate_wardens') } };
}

/**
 * What the player lacks, by material id, each once, the most pressing first; eight at most (the slate's chips).
 * 1. From the current goal (`goalGoods`): the materials whose bags and Vault together hold less than it asks.
 * 2. From `wantsOf(g, now)`, in its order (quests, then the best paid): the materials whose bags and Vault together hold
 *    less than `wantedOf`.
 * 3. From recipes: for each skill in SKILLS order, the known recipe (`playerKnowsRecipe`) of the highest level at or under
 *    the player's (a tie: the last in PLAYER_RECIPES), its inputs `g.craftHave` is short of.
 * A lacking good nobody gathers (no NODE_DEFS row `yields` it) is replaced by the inputs of the first recipe that makes it
 * (`outMat.id`), one step down only, those the player is short of; inputs nobody gathers are dropped.
 */
export function lacksOf(g: Game, now: number): string[] {
  return lacking(g, now).mats;
}

/** `lacksOf`, and how many at its head are the current goal's. */
function lacking(g: Game, now: number): { mats: string[]; goal: number } {
  const out: string[] = [];
  const add = (mat: string) => void (out.length < 8 && !out.includes(mat) && out.push(mat));
  /** A good the player lacks: itself where somebody can gather it, else what it is made of, one step down. */
  const lack = (mat: string) => {
    if (GATHERED.has(mat)) return add(mat);
    for (const i of PLAYER_RECIPES.find((r) => r.outMat?.id === mat)?.inputs ?? []) if (GATHERED.has(i.id) && g.craftHave(i.id) < i.qty) add(i.id);
  };
  const held = (mat: string) => countMat(g.p.inv, mat) + countMat(g.p.stash, mat);
  for (const [mat, n] of goalGoods(g)) if (held(mat) < n) lack(mat);
  const goal = out.length;
  const wants = wantsOf(g, now);
  for (const w of wants) if (!w.quiet && held(w.mat) < wantedOf(wants, w.mat)) lack(w.mat);
  for (const s of SKILLS) {
    const lvl = g.level(s.id);
    let top: (typeof PLAYER_RECIPES)[number] | undefined;
    for (const r of PLAYER_RECIPES) if (r.skill === s.id && r.level <= lvl && (!top || r.level >= top.level) && playerKnowsRecipe(mine(g), r)) top = r;
    for (const i of top?.inputs ?? []) if (g.craftHave(i.id) < i.qty) lack(i.id);
  }
  return { mats: out, goal };
}

/** What some node of the world gives, plain or to who is after it (aims.ts). */
const GATHERED: ReadonlySet<string> = new Set([...NODE_DEFS.map((n) => n.yields), ...NODE_AIMS.map((a) => a.id)]);

/** The open grounds of a good, as the snapshot tells them; an aim's good is where its node's plain good is. Undefined: not told yet. */
export function groundsFor(g: Game, mat: string): readonly GroundRow[] | undefined {
  const { grounds } = townWire(g);
  return grounds && (grounds[aimNode(mat)?.yields ?? mat] ?? []);
}

/**
 * The open grounds of a good (`groundsFor`, already nearest by road first, 3 at most), as rows: id
 * `ground:<mat>:<i>`, icon the material's, text the district, sub `<wayText(g, x, y, road)> · <levelText(lo, hi)>`, act
 * `pinAct`; an aim's good names its node first (`Pine Tree · `). None: []. A ground whose lowest level is more than 5 over the player's: `danger`, the button as before.
 */
export function groundRows(g: Game, mat: string): CardRow[] {
  const node = aimNode(mat);
  const from = node ? `${node.name} · ` : '';
  return (groundsFor(g, mat) ?? []).map(([district, x, y, [lo, hi], road], i) => ({
    id: `ground:${mat}:${i}`, icon: MAT[mat].icon, text: district, sub: `${from}${wayText(g, x, y, road)} · ${levelText(lo, hi)}`, act: pinAct(g, x, y, district, lo, hi),
    ...(tooStrong(g, lo) && { danger: TOO_STRONG }),
  }));
}

/**
 * Kit. Rows: `parcelCards`; then for each of `lacksOf`'s goods that has a ground, its nearest ground not marked too strong
 * (else its nearest), the text `<material name> · <district>`; the marked ones after all the others, three rows in all.
 * Facts (`FactsOf<'courier'>`): `nothing` {} when nothing is lacking; `nowhere` { mat } when the first good lacking has no
 * ground; else, of the first row: `hard` { mat, dir } when it is marked; `goal` { mat, dir, far } when its good is the
 * current goal's and its ground starts at level 1; else `found` { mat, dir, far }. Before the snapshot told the grounds
 * (`grounds` absent): no ground row. Then `parcelFacts` and `hourFacts`. No `mark`. (`have`, `lastPin`, `slate` are the card's to
 * add: townvoice.ts `Memory`.)
 */
export function kit(g: Game, now: number): SeatAnswer {
  const parcels = parcelCards(g, now);
  const rows = parcels.slice();
  const facts: FactsOf<'courier'> = {};
  const { grounds } = townWire(g);
  if (grounds) {
    const { mats, goal } = lacking(g, now);
    const found = mats.flatMap((mat, n) => {
      const list = groundRows(g, mat);
      const i = Math.max(0, list.findIndex((r) => !r.danger));
      return list.length ? [{ mat, row: list[i], at: groundsFor(g, mat)![i], ofGoal: n < goal }] : [];
    });
    // (a stable sort: on each side of it the goods keep their order)
    found.sort((a, b) => Number(!!a.row.danger) - Number(!!b.row.danger));
    for (const { mat, row } of found.slice(0, ROWS_MAX - rows.length)) rows.push({ ...row, text: `${MAT[mat].name} · ${row.text}` });
    const first = found[0];
    if (!mats.length) facts.nothing = {};
    else if (!groundsFor(g, mats[0])?.length) facts.nowhere = { mat: mats[0] };
    else if (first) {
      const [, x, y, [lo], road] = first.at;
      const told = { mat: first.mat, dir: compass(x - g.p.x, y - g.p.y), far: farWord(roadTo(g, x, y, road)) };
      if (first.row.danger) facts.hard = { mat: told.mat, dir: told.dir };
      else if (first.ofGoal && lo <= 1) facts.goal = told;
      else facts.found = told;
    }
  }
  return { rows, facts: { ...facts, ...parcelFacts(g, now, parcels), ...hourFacts(g, now), ...questFacts(g, 'courier') } };
}

/**
 * The pin's button: `{ label: 'Pin the way', op: 'pin', args: [x, y, name, lo, hi] }`; while the road guide leads to that very
 * point (`g.world.guide?.pin?.ground` and the same `floor(x), floor(y)`), `{ label: 'Unpin', op: 'unpin', args: [] }`.
 */
export function pinAct(g: Game, x: number, y: number, name: string, lo: number, hi: number): CardRow['act'] {
  const pin = g.world.guide?.pin;
  if (pin?.ground && Math.floor(pin.x) === Math.floor(x) && Math.floor(pin.y) === Math.floor(y)) return { label: 'Unpin', op: 'unpin', args: [] };
  return { label: 'Pin the way', op: 'pin', args: [x, y, name, lo, hi] };
}

/**
 * Ressa. Rows:
 * 1. id `pot:eat`: icon '🍲', text `17 bowls in the pot` (`bowlsIn(pts)`; one: `1 bowl in the pot`; none: `The pot is empty`), sub
 *    `+3 health a second for 20 minutes` (from BOONS[POT_BOON]), act `{ label: 'Eat a bowl', op: 'potEat', args: [] }`; `why`: `You
 *    have had yours today. The next in 5h 12m.` when `g.p.town?.bowl === realmDay(now)` (`fmtDuration(untilNextDay(now))`),
 *    else `Nothing in it yet.` when there is no bowl.
 * 2. id `pot:give`: the good to put in: of POT_TAKES, what the bags hold less what is kept back (`keptBack`: quests,
 *    notices that can be filled, the belt) and what the current goal asks, the one of the lowest
 *    base value (a tie: POT_TAKES order), `q` = that many, 10 at most, and no more than the pot has room for
 *    (`ceil((POT_FULL - pts) / baseValue)`). Text `qtyName(mat, q)`, sub `makes a quarter of a bowl` (`bowlPart`) when under
 *    24, else `makes 2 bowls` (rounded down; one: `makes a bowl`), act `{ label: 'Put in', op: 'potGive', args: [mat, q] }`. No
 *    such good: icon '🐟', text `Fish, crops, a plain meal`, act with label 'Put in', args ['', 0], why `You carry none to spare.`.
 *    The pot full, whatever is carried: icon '🐟', text `The pot is full. Not one fish more.`, no act.
 * 3. id `pot:by`, when `by` has names: icon '📜', text `On the slate: Bram, Ash, Maelis_77` (all five), no act.
 * Facts (`FactsOf<'innkeeper'>`): `had` {} (today's bowl eaten); `empty` {} at no bowl; `low` {} under five; else `bowls` { n }.
 * `hurt` {} when `g.p.hp < g.stats.maxHp / 2`. `catch` {} at the goal `cook`, with fish for it. Then `hourFacts`. No `mark`.
 * A beginner: no button that cannot be pressed for want of goods (an empty pot is said without one, `pot:give` is left out,
 * and then `emptyNew` for `empty`).
 */
export function ressa(g: Game, now: number): SeatAnswer {
  const [pts, by] = townWire(g).pot;
  const bowls = bowlsIn(pts);
  const starting = beginner(g);
  const had = g.p.town?.bowl === realmDay(now);
  const { value, dur } = BOONS[POT_BOON].buff;
  const eat: CardRow = {
    id: 'pot:eat', icon: '🍲', text: bowls ? `${bowls} ${bowls > 1 ? 'bowls' : 'bowl'} in the pot` : 'The pot is empty',
    sub: `+${value} health a second for ${dur / 60} minutes`, act: { label: 'Eat a bowl', op: 'potEat', args: [] },
  };
  if (had) eat.why = `You have had yours today. The next in ${fmtDuration(untilNextDay(now))}.`;
  else if (!bowls) {
    eat.why = 'Nothing in it yet.';
    if (starting) {
      delete eat.act;
      delete eat.why;
      eat.sub = `A bowl gives ${eat.sub}`;
    }
  }
  const give = giveRow(g, now, pts);
  const idle = starting && !!give.why;
  const rows: CardRow[] = idle ? [eat] : [eat, give];
  if (by.length) rows.push({ id: 'pot:by', icon: '📜', text: `On the slate: ${by.join(', ')}` });
  const facts: FactsOf<'innkeeper'> = {};
  if (had) facts.had = {};
  else if (!bowls) facts[idle ? 'emptyNew' : 'empty'] = {};
  else if (bowls < 5) facts.low = {};
  else facts.bowls = { n: bowls };
  if (atGoal(g, 'cook') && countMat(g.p.inv, 'fish_minnow')) facts.catch = {};
  if (g.p.hp < g.stats.maxHp / 2) facts.hurt = {};
  return { rows, facts: { ...facts, ...hourFacts(g, now), ...questFacts(g, 'innkeeper') } };
}

/** Under a bowl, in words: the nearest plain fraction, "about" when it is not that very one. */
export function bowlPart(points: number): string {
  if (points * 8 < BOWL) return 'a few spoonfuls';
  if (points * 8 >= BOWL * 7) return 'nearly a bowl';
  const [share, word] = FRACTIONS.reduce((a, b) => (Math.abs(b[0] * BOWL - points) < Math.abs(a[0] * BOWL - points) ? b : a));
  return `${Math.abs(share * BOWL - points) < 1e-6 ? '' : 'about '}${word}`;
}
const FRACTIONS: readonly [number, string][] = [[1 / 4, 'a quarter of a bowl'], [1 / 3, 'a third of a bowl'], [1 / 2, 'half a bowl'], [2 / 3, 'two thirds of a bowl'], [3 / 4, 'three quarters of a bowl']];

/** What the player could put in the pot: the cheapest good they carry that nothing and nobody asks them for. */
function giveRow(g: Game, now: number, pts: number): CardRow {
  if (pts >= POT_FULL) return { id: 'pot:give', icon: '🐟', text: 'The pot is full. Not one fish more.' };
  const kept = keptBack(g, wantsOf(g, now));
  let mat = '';
  let free = 0;
  for (const id of POT_TAKES) {
    const n = countMat(g.p.inv, id) - kept(id) - goalNeed(g, id);
    if (n <= 0 || (mat && MAT[id].baseValue >= MAT[mat].baseValue)) continue;
    mat = id;
    free = n;
  }
  if (!mat) return { id: 'pot:give', icon: '🐟', text: 'Fish, crops, a plain meal', act: { label: 'Put in', op: 'potGive', args: ['', 0] }, why: 'You carry none to spare.' };
  const worth = MAT[mat].baseValue;
  const q = Math.min(free, 10, Math.ceil((POT_FULL - pts) / worth));
  const points = q * worth;
  const made = Math.floor(points / BOWL);
  return {
    id: 'pot:give', icon: MAT[mat].icon, text: qtyName(mat, q), sub: points < BOWL ? `makes ${bowlPart(points)}` : made > 1 ? `makes ${made} bowls` : 'makes a bowl',
    act: { label: 'Put in', op: 'potGive', args: [mat, q] },
  };
}
