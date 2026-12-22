/**
 * The Long Round (Quests Q11b; docs/design/quests3b-build.md §2): a weekly notice for the late game, one road and one
 * hand out of data/questround.ts. The week and the realm's seed pick them (no rng, nothing saved): the same round for
 * every player. notices.ts posts it beside the week's riddle, with the same cycle. DOM-free.
 */
import { ROUND, ROUND_HANDS, ROUND_ROADS, type RoundRoad, type RoundRow } from '../data/questround';
import type { ChestSpec, QuestDef } from '../data/quests';
import { MAX_LEVEL, xpToNext } from '../data/skills';
import { SCORCH_ID } from '../data/outpost';
import type { Game } from './game';

export const ROUND_ID = 'rq_round';
/** Offered from this Combat level, once this guided goal is done. */
export const ROUND_COMBAT = 46;
export const ROUND_GOAL = 'stair';
/** Its xp: this share of the next level of the road's skill, at least so much, to the nearest hundred. */
export const ROUND_XP_SHARE = 0.1;
export const ROUND_XP_MIN = 1500;
export const ROUND_CHEST: ChestSpec = { owed: true, follow: true };
export const roundXp = (level: number): number => Math.max(ROUND_XP_MIN, Math.round((xpToNext(Math.min(level, MAX_LEVEL)) * ROUND_XP_SHARE) / 100) * 100);

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  // (stirred to the last bit: weeks and rows that differ by one letter must not score alike)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The row with the best score in `week`, of those known by week `asOf` and not in `out`. */
function draw<T extends RoundRow>(rows: readonly T[], seed: number, week: number, asOf = week, out: readonly (string | undefined)[] = []): T | undefined {
  let best: T | undefined;
  let top = -1;
  for (const r of rows) {
    const h = (r.since ?? 0) > asOf || out.includes(r.id) ? -1 : hash(`${seed}|${ROUND_ID}|${week}|${r.id}`);
    if (h > top) (top = h), (best = r);
  }
  return best;
}
/**
 * The week's road, never the same two weeks running: an even week takes the best score; an odd one leaves out the roads
 * of the weeks on both sides (so no week looks further than its neighbours). The week after is judged by the rows known
 * now, so a row released later (`since`) never changes the week that is running.
 */
export const roundRoad = (seed: number, week: number, rows: readonly RoundRoad[] = ROUND_ROADS): RoundRoad | undefined =>
  week % 2 === 0 ? draw(rows, seed, week) : draw(rows, seed, week, week, [draw(rows, seed, week - 1)?.id, draw(rows, seed, week + 1, week)?.id]);
export const roundHand = (seed: number, week: number, rows: readonly RoundRow[] = ROUND_HANDS): RoundRow | undefined => draw(rows, seed, week);

export interface LongRound {
  week: number;
  road: RoundRoad;
  hand: RoundRow;
  def: QuestDef;
}
const CACHE = new WeakMap<Game, Map<number, LongRound>>();

/** The round of `week`, its xp for the acting player's level now (the card and the claim read the same). Null without rows. */
export function longRound(g: Game, week: number): LongRound | null {
  let m = CACHE.get(g);
  if (!m) CACHE.set(g, (m = new Map()));
  let r = m.get(week);
  if (!r) {
    const road = roundRoad(g.s.seed, week);
    const hand = roundHand(g.s.seed, week);
    if (!road || !hand) return null;
    if (m.size > 8) m.clear();
    m.set(week, (r = { week, road, hand, def: roundDef(road, hand, 0) }));
  }
  const n = roundXp(g.level(r.road.skill));
  if (r.def.reward.xp![0].n !== n) r.def = { ...r.def, reward: { ...r.def.reward, xp: [{ skill: r.road.skill, n }] } };
  return r;
}

/** The quest one road and one hand make (exported for the text lint, which reads all sixteen). */
export const roundDef = (road: RoundRoad, hand: RoundRow, xp: number): QuestDef => ({
  id: ROUND_ID,
  kind: 'chain',
  title: ROUND.title,
  giver: { board: true },
  found: ROUND.found,
  band: [ROUND_COMBAT, 99],
  offerAt: ROUND_COMBAT,
  needs: { goals: [ROUND_GOAL] },
  gloss: [...road.gloss, ...hand.gloss, ROUND.gloss],
  clue: `${ROUND.lead} ${road.clue} ${hand.clue}`,
  steps: [...road.steps, ...hand.steps],
  reward: { xp: [{ skill: road.skill, n: xp }], chest: ROUND_CHEST },
  journal: `${road.journal} ${hand.journal} ${ROUND.tail}`,
});

/** Can this realm's players do every round? (A chunked realm has no Scorchwell, and so no factor, no caravan yet.) */
export const roundPosted = (g: Game): boolean => !!ROUND_ROADS.length && (g.delve ? g.delve.over.world : g.world).outposts.some((o) => o.id === SCORCH_ID);
