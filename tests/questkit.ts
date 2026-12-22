// Quest test kit (Q11a; docs/design/quests3a-build.md §5): a character past the guided goals, the player's own click on a
// place, and what they are told. Not a test file. Import it; do not copy it.
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';

export const SEED = 4242;
const T0 = 1_800_000_000_000;
/** A wall-clock ms in this day part. */
export const at = (part: DayPart) => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * { Dawn: 0.02, Day: 0.3, Dusk: 0.6, Night: 0.8 }[part];
export const setPart = (g: Game, part: DayPart) => void (g.wallClock = () => at(part));

/** Past every guided goal, Combat `cl`, by day. */
export function hero(cl: number, raw = newGame('Q', SEED)): Game {
  const g = new Game(raw, SEED);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  setPart(g, 'Day');
  return g;
}
/** Saved and loaded: the same character in a new Game (its clock keeps the day part). */
export function reload(g: Game): Game {
  const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
  g2.wallClock = g.wallClock;
  return g2;
}
export function standAt(g: Game, x: number, y: number) {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}
/** The player's click on a named place: stand by it, then its own use and the act it sends (one Game.update). */
export function clickPlace(g: Game, id: string) {
  const site = (g.world.places ?? []).find((p) => p.id === id)!;
  standAt(g, site.x, site.y);
  g.action = { type: 'place', site };
  g.update(1 / 30);
}
/** Everything the player is told from now on: toasts, lines with no speaker, quest events (`!kind:id`). */
export function hear(g: Game): string[] {
  const out: string[] = [];
  g.on('toast', (t: string) => out.push(t));
  g.on('chat', (m: { from: string; text: string }) => void (m.from || out.push(m.text)));
  g.on('quest', (k: string, id: string) => out.push(`!${k}:${id}`));
  return out;
}
