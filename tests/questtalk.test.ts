// Q11 A1 (H8, H13): what the realm says of the player's quests. docs/design/quests3a-build.md §2.1, ticket A1.
import { describe, it } from 'vitest';

describe('the chat director: questSaid', () => {
  it.todo('says one line, drawn from the side rng only, and never writes lastChat or a shared budget');
  it.todo('one line per area of the player per QUEST_GAP; another area may speak; a quiet realm says nothing');
  it.todo('a speaker who talked under PLAYER_QUIET s ago, or whose area just heard a line, is passed over');
});

describe('remarks on real quest events', () => {
  it.todo('accept and claim each bring one line from an adventurer in sight, with the player\'s name and no open slot');
  it.todo('step, ready, tick, nudge and abandon bring none; a set-aside quest taken up again brings none');
  it.todo('nobody in sight: a friend far off speaks; no friend either: silence');
  it.todo('every line said is a line of the bank for that event: the quest\'s own, or the general one with its title');
  it.todo('the realm\'s client (remoteOp set) and a coarse catch-up (isQuiet) say nothing');
});

describe('the reader never moves the sim', () => {
  it.todo('reader on against off, a quest taken and claimed, 90 s of live play: same adventurers, market, lastChat and rng');
});

describe('the bell (H13)', () => {
  it.todo('ready of q_twice_lost says BELL_LINE once with the solver\'s name, in BELL_COLOR; ready of any other quest does not');
  it.todo('BELL_LINE names its cause, never the skiff, and is not the shrine\'s rift omen in other words');
});
