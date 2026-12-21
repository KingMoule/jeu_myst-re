// S3.4b: the board in realm phases with a keeper (docs/design/server-s3.md "Build plan S3.4b" §1). Worked example:
// tests/s34b-board.test.ts, first test; the stray collector: tests/s34-keeper.test.ts.
import { describe, it } from 'vitest';

describe('S3.4b with a keeper', () => {
  it.todo('two minutes of realm time (1,200 updates of 0.1 s) with a keeper, two Honoured players at an open gathering that ends on the way, a request, an adventurer\'s need, a role need of each player and an aftermath order: zero strays from contracts.ts, needs.ts, gatherings.ts, aftermath.ts or mail.ts');
  it.todo('the same run: both players are in came and have the attendance standing, the keeper\'s own mine has no contracts key, no notice or log entry names "~keeper", and coin drift is 0');
  it.todo('b leaves in the middle of a gathering they sponsored and rejoins after it, all in the same kind of run: paid their thanks once, zero strays from the five files');
});
