// The welcome-back report's lines on a contest and a festival that ended while the player was away (ui/awayreport.ts).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { FEST_GOAL, FEST_LEN, SEASON_LEN, activeFestival, ensureSeason, seasonDef } from '../src/game/seasons';
import { awayLines, awayMark } from '../src/ui/awayreport';

const SEED = 4242;

/** A realm half an hour before the close of season 1's festival, `pts` gathered, `mine` of them the player's. */
function atFestival(pts: number, mine: number): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  g.s.time = SEASON_LEN + FEST_LEN - 1800;
  const sv = ensureSeason(g.s);
  sv.idx = 1;
  sv.fest = { idx: 1, pts, by: mine ? { player: mine } : {} };
  expect(activeFestival(g)).toBeTruthy();
  return g;
}
const away = (g: Game, seconds: number) => {
  const mark = awayMark(g);
  g.sim.catchUp(seconds, { step: 600 });
  return awayLines(g, mark);
};

describe('welcome-back report', () => {
  it('a festival that closed meanwhile is told once, with what the player was thanked with', () => {
    const g = atFestival(FEST_GOAL + 500, 300);
    const { fest } = seasonDef(1);
    const [l, ...rest] = away(g, 7200);
    expect(rest).toEqual([]);
    expect(l.good).toBe(true);
    expect(l.text).toContain(`${fest.name} met its goal`);
    expect(l.text).toContain(`Your 300 points earned you a ${fest.keepsake}`);
    expect(g.s.season!.keepsakes).toBe(1);
    // the next absence does not tell it again
    expect(away(g, 7200)).toEqual([]);
  });

  it('a goal met without the player claims no thanks; a festival still open says nothing', () => {
    const g = atFestival(FEST_GOAL + 500, 0);
    expect(away(g, 600)).toEqual([]);
    const [l] = away(g, 7200);
    expect(l.good).toBe(false);
    expect(l.text).not.toContain('Your');
  });

  it('a contest under way is told as called off; an offer that lapsed is not', () => {
    const g = new Game(newGame('Q', SEED), SEED);
    const a = g.s.agents[0];
    const cur = { from: a.id, name: a.name, wager: 20, expires: g.now + 60 };
    g.s.rivalry = { next: 0, cur: { ...cur, start: g.now, until: g.now + 900 } };
    expect(away(g, 3600).map((l) => l.text).join()).toContain(`contest with ${a.name} was called off`);
    g.s.rivalry = { next: 0, cur: { ...cur, expires: g.now + 60 } };
    expect(away(g, 3600).some((l) => l.text.includes('contest'))).toBe(false);
  });
});
