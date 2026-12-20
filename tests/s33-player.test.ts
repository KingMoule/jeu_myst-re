// S3.3a: what was already each player's (PlayerState) stays theirs with two actors: goals, lore, attune, sets.
// docs/design/server-s3.md "Build plan S3.3" §3 W1.3. Travel holds no player state (S3.1b audit): no test.
import { describe, it } from 'vitest';

describe('S3.3 goals per player', () => {
  it.todo('b holds 5 pine logs, a none: after 2.1 s of g.update, b has goal "chop" in goalsDone and its reward in gold, a has neither');
  it.todo('the "outpost" goal: a found Sallowmere (outpostTick), both past "mire": after the goal tick a has "outpost", b not');
  it.todo('the goal toast and "Goal complete" line are said as the finisher (g.toast spied: g.actor is b when b completes)');
});

describe('S3.3 lore per player', () => {
  it.todo('as b, playerHarvest on a pine tree raises b\'s lore count of tree_pine by 1; a\'s lore stays undefined');
  it.todo('curio salt is each character\'s own: curioSalt(charOf(a)) differs from curioSalt(charOf(b)) for different `created`');
  it.todo('loreTuning(g.s, def) inside withActor(b) reads b\'s rank (g.s.player is b\'s character while b acts)');
});

describe('S3.3 attune and sets per player', () => {
  it.todo('b (Combat 10, a sword) picks an attunement: attunePicks(charOf(b), "sword") has it, a\'s picks are empty; recalc as each gives each their own stats');
  it.todo('set powers per actor: b wears a full set, a nothing: g.withActor(b, () => g.stats.powers) has the set\'s power, a\'s stats.powers has not');
});
