// The week's riddle solved, on screen (its sounds: audio/questcues.ts). The player's own solve gets a burst of gold
// where they stand (the Questbook's toast already says it is done); an adventurer's is one line of the realm's news,
// at most once a week (game/notices.ts emits it for the first solver only).
import type { Game } from '../game/game';
import { WEEK_ID, firstSolver, weekIndex } from '../game/notices';
import { bookOpen, questStatus } from '../game/quests';

/**
 * Is the player told of an adventurer's solve (line and sound)? Only once the Questbook is open to them. One solved
 * while the tab slept is told as they come back; one from before the game loaded is left to the Chronicle.
 */
export const riddleNewsHeard = (g: Game) => bookOpen(g);

/** The news line. The name is missing where the realm's book is not mirrored (the server path). */
export function riddleNewsLine(g: Game): string {
  const who = firstSolver(g.s, weekIndex(g.now)) ?? 'An adventurer';
  return `${who} has solved the week's riddle.${questStatus(g, WEEK_ID) === 'active' ? ' Yours still counts.' : ''}`;
}

export function hookRiddleNews(g: Game, toast: (text: string, color: string, ms: number) => void) {
  g.on('quest', (kind: string, id: string) => {
    if (kind === 'ready' && id === WEEK_ID) g.addFx('levelup', g.p.x, g.p.y);
  });
  g.on('questRealm', (kind: string) => {
    if (kind === 'solve' && riddleNewsHeard(g)) toast(riddleNewsLine(g), 'var(--soft)', 4000);
  });
}
