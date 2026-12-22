// S3.6a (docs/design/server-s3.md "Build plan S3.6" §3): the realm's documents by themselves: versions and migrations,
// the split of an S2 realm on damaged data, and the repairs of a player's own world as they join.
import { describe, expect, it } from 'vitest';
import { isPlayerRef } from '../src/game/actor';
import { NAMES_DOC_VERSION, PLAYER_DOC_VERSION, REALM_DOC_VERSION, refFor } from '../server/realmdocs';

describe('S3.6a: versions', () => {
  it("a character's name in the realm's records is made of their number, and the game knows it for a player's", () => {
    expect([refFor(7), isPlayerRef(refFor(7))]).toEqual(['p:7', true]);
    expect([REALM_DOC_VERSION, PLAYER_DOC_VERSION, NAMES_DOC_VERSION]).toEqual([2, 2, 2]);
  });
  it.todo('every document refuses a newer version and upgrades version 1');
  it.todo("another character's document is refused; a register with a number twice keeps the first");
});

describe('S3.6a: the storage', () => {
  it.todo('listDocs names the documents of one folder, also one whose current file is gone, and none of what lies deeper');
});

describe('S3.6a: the split and the repairs', () => {
  it.todo('a good world goes through the repairs unchanged');
  it.todo('any key of the S2 world damaged in any way: the split and the join still work, and touch nothing else');
  it.todo('any key of a saved own world damaged, one level down too: the join works, with the rest as it was');
  it.todo('a character that cannot be read throws; nobody to give the world to drops it');
});
