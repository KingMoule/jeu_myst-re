// S3.6a (docs/design/server-s3.md "Build plan S3.6"): the realm host's documents and seats, on the documents an S2 host
// wrote (tests/s36-kit.ts): the split of its one player's world, crashes between and inside the writes, joins and leaves
// that cross, writes that fail.
import { describe, expect, it } from 'vitest';
import { RealmFull, Seats } from '../server/seats';

describe('S3.6a: the split of an S2 realm', () => {
  it.todo('the one who played it comes up with everything the realm kept for "the player"; nothing is left under that name');
  it.todo('a crash at any step of any write of a session gives back one moment of the realm and everyone in it, and never a coin or a thing more or less');
});

describe('S3.6a: seats', () => {
  it('the lock: joins of one character run one after the other, in order, a failed one too; one on their way in holds a seat', async () => {
    const seats = new Seats(1);
    const said: string[] = [];
    const slow = (what: string, ok = true) => async () => {
      said.push(`${what} in`);
      await new Promise((go) => setTimeout(go, 5));
      said.push(`${what} out`);
      if (!ok) throw new Error(what);
      return what;
    };
    const a = seats.enter('pa', slow('a', false));
    const b = seats.enter('pa', slow('b'));
    await expect(seats.enter('pb', slow('c'))).rejects.toBeInstanceOf(RealmFull);
    await expect(a).rejects.toThrow('a');
    expect(await b).toBe('b');
    expect(said).toEqual(['a in', 'a out', 'b in', 'b out']);
    expect(await seats.enter('pb', slow('d'))).toBe('d'); // (nobody sat down: the seat is free again)
  });
  it.todo('two at once: each their own actor, bags and loot; a third is refused; a name is never taken twice');
  it.todo('a document that cannot be written: the character stays carried, and comes back from the realm\'s own document');
});
