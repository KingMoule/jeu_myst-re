// S3.4b: adventurers' needs and quest roles' needs with several players (docs/design/server-s3.md "Build plan S3.4b" §3
// "Needs"). Worked example: tests/s34b-board.test.ts, first test.
import { describe, it } from 'vitest';

describe('S3.4b needs', () => {
  it.todo('one need, two players: b fills it first and is paid playerPay(n) from the poster\'s purse, the hides are in the poster\'s bag; a then gets "gone" and keeps their hides; coin drift 0 and no new ledger line');
  it.todo('the log names who filled it: you is "p:Bryn" and by "Bryn" for b\'s, you is true and by "Wick" for the solo player\'s, no key you on an adventurer\'s (agentFill); the poster\'s bond moved by PLAYER_BOND toward the filler\'s ref only');
  it.todo('a poster who cannot pay: b gets "gone", keeps the goods, the notice is down and gone counts one');
  it.todo('the same quest for two players: postRoleNeed as a and as b for quest "q" with two adventurers; roleNeed(g.s, "q", ref) finds each one\'s own (the solo one has no key to, the other to = "p:Bryn"); a filling b\'s gets "gone"; withdrawRoleNeed as b takes b\'s down and leaves a\'s');
  it.todo('dropOrphanNeeds as b (who has no such quest) takes b\'s own orphan down and never a\'s; as a (no such quest either) takes a\'s');
  it.todo('an absent player\'s role need: while b is in the game needsTick keeps it past expiresAt; after b leaves it stays until expiresAt, then comes down and counts expired; its poster keeps their gold');
  it.todo('sanitizeNeeds on a saved board keeps two role needs of the same quest with different to, drops a second one with the same quest and to, and deletes a to that is not a player\'s ref or that sits on an ordinary need');
});
