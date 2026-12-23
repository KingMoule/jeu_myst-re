// The week's riddle, the middle levels' rows (the Old Lookout, the Hollow Stump, the Ferryman's Skiff, the Keeping
// Pool): each one and each of its goods from offer to claim through the real click path, an adventurer answering each,
// and `since`: no week before week 3 is drawn differently than it was before they came.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { BOOK_GOAL } from '../src/data/quests';
import { PLACE } from '../src/data/places';
import { MAT } from '../src/data/items';
import { RIDDLE_PARTS, RIDDLE_SITES, riddleNudges } from '../src/data/questrites';
import { dayPhase, timeOfDay, type DayPart } from '../src/render/daylight';
import { accept, claim, questStatus, sanitizeQuests } from '../src/game/quests';
import { WEEK_ID, WEEK_LEN, firstSolver, noticesCatchUp, weekRiddle } from '../src/game/notices';

const SEED = 4242;
const SINCE = 3;
const FIRST = RIDDLE_SITES.filter((s) => !s.since);
const NEW = RIDDLE_SITES.filter((s) => s.since);
const PAIRS = NEW.flatMap((s) => s.items.map((i) => [s.place, i.item] as const));

/** The realm's seed is the draw's salt (`GameState.seed`): any one, over the same map. */
function game(salt?: number): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  if (salt !== undefined) g.s.seed = salt;
  g.p.goalsDone = GOAL_ORDER.slice(0, GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL) + 1).map((x) => x.id);
  g.p.quests = sanitizeQuests(g.p);
  g.p.quests.d.push('q_bread_bristles');
  return g;
}
function wallAt(part: DayPart): number {
  for (let t = 1_800_000_000_000; ; t += 60_000) if (timeOfDay(dayPhase(t)).part === part) return t;
}
function clickPlace(g: Game, id: string) {
  const site = g.world.places.find((p) => p.id === id)!;
  g.p.x = site.x + 0.5;
  g.p.y = site.y + 0.5;
  g.path = [];
  g.action = { type: 'place', site };
  g.update(1 / 30);
}
/** The first week that asks for `item` at `place`. */
function weekOf(g: Game, place: string, item: string): number {
  for (let w = SINCE; w < SINCE + 600; w++) {
    const r = weekRiddle(g, w)!;
    if (r.site.place === place && r.item === item) return w;
  }
  throw new Error(`no week asks for ${item} at ${place}`);
}
const told = (g: Game, w: number) => {
  const r = weekRiddle(g, w)!;
  return `${r.site.place}|${r.item}|${r.part}|${r.def.clue}`;
};

describe('the middle riddles: the rows', () => {
  it('are four, for the middle levels, at places the riddle did not use, each from week 3', () => {
    expect(NEW.map((s) => s.place)).toEqual(['gw_lookout', 'gw_cache', 'mf_skiff', 'mf_pool']);
    for (const s of NEW) {
      expect(s.since, s.place).toBe(SINCE);
      expect(s.band[0], s.place).toBeGreaterThanOrEqual(14);
      expect(s.band[1], s.place).toBeLessThanOrEqual(46);
      expect(FIRST.some((f) => f.place === s.place), s.place).toBe(false);
    }
  });

  it('the first nudge never names the thing or the place, for every item', () => {
    for (const s of NEW)
      s.items.forEach((it, i) => {
        for (const part of Object.keys(RIDDLE_PARTS) as DayPart[]) {
          const n1 = riddleNudges(s, i, part, { place: PLACE[s.place].name, item: MAT[it.item].name })[0].toLowerCase();
          expect(n1).not.toContain(MAT[it.item].name.toLowerCase());
          expect(n1).not.toContain(PLACE[s.place].name.replace(/^The /, '').toLowerCase());
          expect(n1.length).toBeLessThanOrEqual(230);
        }
      });
  });
});

describe('the middle riddles: weeks already drawn', () => {
  it('weeks 0 to 2 of a live realm (every save has this seed) read word for word as in v0.229.1', () => {
    const g = game();
    expect(g.s.seed).toBe(1337);
    expect([0, 1, 2].map((w) => told(g, w))).toEqual([
      'mf_shrine|herb_mirewort|Dawn|Whoever brings something green that grows with wet feet to the basin the drowned one keeps, when the day is new, is remembered.',
      "ar_beacon|cinder|Night|Take a spark waiting for a wick at the beacon choked with ash. Go when the town's windows are lit.",
      'mf_lantern|pot_heal_2|Dusk|Take medicine in a small bottle where a lamp hangs over the silt. Go when the sky goes red.',
    ]);
  });

  it('over 60 other seeds those weeks take the first release\'s row, by its own rule; the new rows come after', () => {
    const fnv = (s: string) => {
      let h = 0x811c9dc5;
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
      return h >>> 0;
    };
    const g = game();
    const seen = new Set<string>();
    for (let salt = 1; salt <= 60; salt++) {
      const h = Object.assign(Object.create(g) as Game, { s: { ...g.s, seed: salt } }); // same map, its own draws
      for (let w = 0; w < SINCE; w++) {
        const x = fnv(`${salt}|rq_week|${w}`);
        const site = FIRST[x % FIRST.length];
        expect([weekRiddle(h, w)!.site.place, weekRiddle(h, w)!.item], `seed ${salt} week ${w}`).toEqual([site.place, site.items[(x >>> 5) % site.items.length].item]);
      }
      for (let w = SINCE; w < SINCE + 5; w++) seen.add(weekRiddle(h, w)!.site.place);
    }
    expect([...seen].sort()).toEqual(RIDDLE_SITES.map((s) => s.place).sort());
  });
});

describe('the middle riddles: from offer to claim', () => {
  it.each(PAIRS)('%s, %s', (place, item) => {
    const g = game();
    const w = weekOf(g, place, item);
    const r = weekRiddle(g, w)!;
    g.s.time = WEEK_LEN * w + 100;
    // not offered to a new hand; offered to one in its band
    expect(questStatus(g, WEEK_ID)).not.toBe('available');
    g.p.xp.combat = xpForLevel(r.site.band[0]);
    expect(questStatus(g, WEEK_ID)).toBe('available');
    expect(accept(g, WEEK_ID)).toBe(true);
    addMat(g.p.inv, item, 1);
    // the wrong hour takes nothing (the place's own first story is told here)
    g.wallClock = () => wallAt(r.part === 'Day' ? 'Night' : 'Day');
    clickPlace(g, place);
    expect(questStatus(g, WEEK_ID)).toBe('active');
    expect(countMat(g.p.inv, item)).toBeGreaterThanOrEqual(1);
    // the right hour, one click: one of the thing is taken
    g.wallClock = () => wallAt(r.part);
    const had = countMat(g.p.inv, item);
    clickPlace(g, place);
    expect(questStatus(g, WEEK_ID)).toBe('ready');
    expect(countMat(g.p.inv, item)).toBe(had - 1);
    const gold = g.p.gold;
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.gold).toBe(gold + 6 * r.site.band[1]);
    expect(questStatus(g, WEEK_ID)).toBe('done');
  });

  it.each(PAIRS)('an adventurer in band carrying the thing answers it too: %s, %s', (place, item) => {
    const g = game();
    const w = weekOf(g, place, item);
    g.s.time = WEEK_LEN * w + 100;
    for (const a of g.s.agents) delete a.bag[item];
    noticesCatchUp(g, 86400);
    expect(firstSolver(g.s, w)).toBeFalsy();
    const a = g.s.agents[0];
    a.hp = Math.max(1, a.hp);
    a.xp.combat = xpForLevel(weekRiddle(g, w)!.site.band[0] + 2);
    a.bag[item] = 2;
    if (g.sim.combatLevel(a) > weekRiddle(g, w)!.site.band[1] + 8) throw new Error('out of band');
    noticesCatchUp(g, 86400);
    expect(firstSolver(g.s, w)).toBeTruthy();
    expect(a.bag[item]).toBe(1);
  });
});
