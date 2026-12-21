/**
 * The Questbook's sounds: which cue each quest and bounty event plays. Only listens to game events
 * (`quest` from game/quests.ts and game/notices.ts, `questRealm` from game/notices.ts, `bounty` from
 * game/questboard.ts); the game never calls audio.
 * Every cue goes through the same `play` as the other effects (sfx.ts): the Sound toggle, the volume and the
 * per-cue throttle (GAP) apply.
 */
import { WEEK_ID } from '../game/notices';
import { BELL_QUEST } from '../game/questtalk';
import type { SfxKind } from './sfx';

type Play = (kind: SfxKind, arg?: string | number | boolean) => void;
type Hub = { on(ev: string, fn: (...a: any[]) => void): void; p: { x: number; y: number } };

/**
 * The cue for a `quest` event kind (and the quest's id: the week's riddle has its own when it is solved); null for those
 * that stay silent ('tick' rides on the kill or gather sound).
 */
export function questCue(kind: string, id?: string): SfxKind | null {
  switch (kind) {
    case 'accept':
      return 'questFind';
    case 'step':
      return 'questStep';
    case 'ready':
      return id === WEEK_ID ? 'questSolve' : 'questReady';
    case 'claim':
      return 'questClaim';
    case 'nudge':
      return 'questHint';
    default:
      return null;
  }
}

/** Tiles beyond which another's bounty bell is at its floor level. */
export const BOUNTY_HEAR = 60;

/** Level (0.15..1) of the bell for a bounty another claimed `d` tiles away: closer is louder, never silent (an event). */
export function bountyLevel(d: number): number {
  return Math.max(0.15, 1 - Math.max(0, d) / BOUNTY_HEAR);
}

/** Wire the Questbook cues on a game. `news`: is the player told of an adventurer's solve now (ui/riddlenews.ts)? */
export function hookQuestCues(g: Hub, play: Play, news: () => boolean = () => true) {
  g.on('quest', (kind: string, id?: string) => {
    const cue = questCue(kind, id);
    if (cue) play(cue);
    // the Drowned Shrine's bell answers this riddle and no other (never the rift omen, never the shrine's daily ring)
    if (kind === 'ready' && id === BELL_QUEST) play('questBell');
  });
  g.on('questRealm', (kind: string) => {
    if (kind === 'solve' && news()) play('questSolveFar');
  });
  g.on('bounty', (mine: boolean, x: number, y: number) => {
    if (mine) play('bounty');
    else play('bountyFar', bountyLevel(Math.hypot((x ?? g.p.x) - g.p.x, (y ?? g.p.y) - g.p.y)));
  });
}
