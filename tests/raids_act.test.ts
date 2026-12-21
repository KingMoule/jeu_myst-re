// Q11 A2.3 (H4): driving raiders off a warren is an act a quest can ask for. docs/design/quests3a-build.md §2.3.
import { describe, it } from 'vitest';

describe('the raid act', () => {
  it.todo('the player drives the pack off: one act `raid`, n 1, no id, sent once stats.raids counts it');
  it.todo('a pack that slinks away, or one driven off by adventurers alone, sends none');
  it.todo('a raid ended by the catch-up sends none');
});
