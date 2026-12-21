/**
 * What the realm says of the player's quests (Q11 H8, H13; docs/design/quests3a-build.md §2). It only listens to the
 * runner's `quest` events (quests.ts): one adventurer may remark on a quest just taken or claimed, in the words of
 * data/questchat.ts, and the Drowned Shrine's bell answers one riddle.
 *
 * It never moves the sim: the chat director's `questSaid` draws from the `side` rng and only reads the shared budgets;
 * nothing here writes an adventurer or the save. Per player: a realm server runs it as the acting player, and the
 * client's copy of the game (`remoteOp`), which hears the same events again, stays quiet. DOM-free.
 */
import { dist } from '../core/util';
import { QUEST_BY_ID, QUEST_TALK } from '../data/questchat';
import type { AnswerTone } from '../data/chatbank';
import { refOf } from './actor';
import { FRIEND, GRUDGE, affinity } from './bonds';
import { PLAYER_SIGHT, type ChatRng } from './chatdirector';
import { defOf } from './quests';
import type { Game } from './game';
import type { AgentState } from './state';

/** The riddle the shrine's bell answers (the cue is audio/questcues.ts). */
export const BELL_QUEST = 'q_twice_lost';
export const BELL_LINE = "The Stilt Lantern's last notch is cut through. Far out in the Mirefen, the Drowned Shrine's bell rings twice. {p} knows who it is for.";
/** The shrine's own colour (never the violet of its rift omen). */
export const BELL_COLOR = '#cfe0d0';
/** An adventurer this fond of the player speaks as a friend (sim.ts FOND_OF_PLAYER). */
const FOND = 10;
/** Odds of the quest's own lines (QUEST_BY_ID) over the general ones, when it has some. */
export const OWN_ODDS = 0.6;

/** One call, at the end of the Game's constructor. */
export function hookQuestTalk(g: Game) {
  g.on('quest', (kind: string, id: string) => {
    if (g.remoteOp) return;
    if (kind === 'accept' || kind === 'claim') remark(g, kind, id);
    else if (kind === 'ready' && id === BELL_QUEST) g.system(BELL_LINE.split('{p}').join(g.p.name), BELL_COLOR);
  });
}

/** Who can speak of it: whoever stands in sight of the player, else the player's friends, wherever they are. */
function speakers(g: Game): AgentState[] {
  const near: AgentState[] = [];
  const friends: AgentState[] = [];
  const me = refOf(g);
  for (const a of g.sim.online()) {
    if (a.hp <= 0) continue;
    if (!g.delve && dist(a.x, a.y, g.p.x, g.p.y) <= PLAYER_SIGHT) near.push(a);
    else if (affinity(a, me) >= FRIEND) friends.push(a);
  }
  return near.length ? near : friends;
}

function remark(g: Game, cause: 'accept' | 'claim', id: string) {
  const def = defOf(g, id);
  // (a set-aside quest taken up again is no news: its run is older than this moment)
  if (!def || g.sim.isQuiet || (cause === 'accept' && g.p.quests?.a[id]?.t !== g.now)) return;
  g.sim.director.questSaid(g.p.x, g.p.y, speakers(g), (a: AgentState, r: ChatRng) => {
    const own = QUEST_BY_ID[id]?.[cause];
    const bank = QUEST_TALK[cause];
    const pers = bank.byPers[a.personality];
    const v = affinity(a, refOf(g));
    const tone: AnswerTone = v >= FOND ? 'friend' : v <= GRUDGE ? 'rival' : 'plain';
    const text = r.pick(own?.length && r.chance(OWN_ODDS) ? own : pers && r.chance(0.4) ? pers : bank.open[tone]);
    return text.split('{p}').join(g.p.name).split('{quest}').join(def.title);
  });
}
