// S3.6a (docs/design/server-s3.md "Build plan S3.6" §3): the realm's documents by themselves: versions and migrations,
// the split of an S2 realm on damaged data, and the repairs of a player's own world as they join.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { isPlayerRef } from '../src/game/actor';
import { NAMES_DOC_VERSION, PLAYER_DOC_VERSION, REALM_DOC_VERSION, migrateNamesDoc, migratePlayerDoc, migrateRealmDoc, openPlayer, pickHeir, refFor, splitV1, type PlayerDoc } from '../server/realmdocs';
import { DataFormatError, openStorage } from '../server/storage';
import { BRYN, WICK, v1 } from './s36-kit';

const at = { time: 5000, agents: [] };
const heirOf = (docs = v1()) => {
  const list = Object.entries(docs.players).map(([pid, d]) => migratePlayerDoc(d, pid));
  const heir = pickHeir(list)!;
  heir.n = 2;
  return { docs, heir };
};
const JUNK: unknown[] = [null, 0, -1, NaN, 1e300, '', 'player', '__proto__', true, [], [null], [[]], {}, { d: null }, { player: 'x' }, { open: [null, 5, { forYou: 1 }] }];

describe('S3.6a: versions', () => {
  it("a character's name in the realm's records is made of their number, and the game knows it for a player's", () => {
    expect([refFor(7), isPlayerRef(refFor(7))]).toEqual(['p:7', true]);
    expect([REALM_DOC_VERSION, PLAYER_DOC_VERSION, NAMES_DOC_VERSION]).toEqual([2, 2, 2]);
  });

  it('every document refuses a newer version and upgrades version 1', () => {
    for (const f of [migrateRealmDoc, migrateNamesDoc, migratePlayerDoc]) expect(() => f({ v: 99 })).toThrow(DataFormatError);
    const d = v1();
    expect(migrateRealmDoc(d.state)).toMatchObject({ v: REALM_DOC_VERSION, seq: 0, next: 1, carry: {} });
    expect(migrateNamesDoc(d.names)).toEqual({ v: NAMES_DOC_VERSION, next: 3, who: { [BRYN]: { n: 1, name: 'bryn' }, [WICK]: { n: 2, name: 'wick' } } });
    const p = migratePlayerDoc(d.players[BRYN], BRYN);
    expect(p).toMatchObject({ v: PLAYER_DOC_VERSION, id: BRYN, n: 0, seq: 0 });
    expect(Object.keys(p.world)).toEqual(['realm2']);
    // what this build writes, it reads back as it is
    for (const [f, doc] of [[migrateNamesDoc, migrateNamesDoc(null)], [migratePlayerDoc, p]] as const) expect(f(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });

  it("another character's document is refused; a register with a number twice keeps the first", () => {
    expect(() => migratePlayerDoc(v1().players[BRYN], WICK)).toThrow(/another/);
    expect(migrateNamesDoc({ v: 2, next: 1, who: { a: { n: 4, name: 'A' }, b: { n: 4, name: 'B' }, c: 5, d: { n: -1, name: 'D' } } })).toEqual({ v: 2, next: 5, who: { a: { n: 4, name: 'A' } } });
  });
});

describe('S3.6a: the storage', () => {
  it('listDocs names the documents of one folder, also one whose current file is gone, and none of what lies deeper', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hm-s36d-'));
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    expect(await st.listDocs('realms/x/players')).toEqual([]);
    for (const n of ['realms/x/players/p_b', 'realms/x/players/p_a', 'realms/x/state', 'realms/x/players/p_a']) await st.writeDoc(n, { n });
    expect(await st.listDocs('realms/x/players')).toEqual(['p_a', 'p_b']);
    expect(await st.listDocs('realms/x')).toEqual(['state']);
    rmSync(join(dir, 'realms/x/players/p_a.json.gz'));
    expect(await st.listDocs('realms/x/players')).toEqual(['p_a', 'p_b']);
    await expect(st.listDocs('../x')).rejects.toThrow();
    await st.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('S3.6a: the split and the repairs', () => {
  it('a good world goes through the repairs unchanged', () => {
    const { docs, heir } = heirOf();
    splitV1(docs.state.world, heir);
    const w = JSON.parse(JSON.stringify(heir.world));
    const back = openPlayer(heir, { time: docs.state.world.time, agents: docs.state.world.agents });
    expect(back.lost).toEqual([]);
    expect(JSON.parse(JSON.stringify(back.world))).toEqual(w);
    // (a character from before Kilncraft gains it at nothing)
    expect(JSON.stringify(back.character)).toBe(JSON.stringify({ ...heir.character, xp: { ...heir.character.xp, kilncraft: 0 } }));
  });

  it('any key of the S2 world damaged in any way: the split and the join still work, and touch nothing else', () => {
    const keys = ['market', 'ruins', 'places', 'outpost', 'tele', 'contracts', 'works', 'season', 'rift', 'guilds', 'agents', 'rivalry', 'favor', 'sponsorCargo'];
    for (const k of keys)
      for (const j of JUNK) {
        const { docs, heir } = heirOf();
        docs.state.world[k] = j;
        expect(() => splitV1(docs.state.world, heir), `${k} ${JSON.stringify(j)}`).not.toThrow();
        const back = openPlayer(heir, { time: 1, agents: [] });
        expect(back.character.gold).toBe(1234);
        if (k !== 'works') expect(Object.values(back.world.works!.mine)).toEqual([20]);
      }
  });

  it('any key of a saved own world damaged, one level down too: the join works, with the rest as it was', () => {
    const r = new RNG(9);
    const { docs, heir } = heirOf();
    splitV1(docs.state.world, heir);
    const good = JSON.stringify(heir);
    for (const k of Object.keys(heir.world))
      for (const j of JUNK)
        for (let deep = 0; deep < 4; deep++) {
          const d = JSON.parse(good) as PlayerDoc;
          const w = d.world as Record<string, any>;
          if (deep) w[k][r.pick(Object.keys(w[k]))] = j;
          else w[k] = j;
          const back = openPlayer(d, { time: docs.state.world.time, agents: [] });
          expect(back.character.gold, `${k} ${deep} ${JSON.stringify(j)}`).toBe(1234);
          const other = k === 'mailbox' ? 'season' : 'mailbox';
          expect(JSON.stringify((back.world as any)[other])).toBe(JSON.stringify(w[other]));
        }
  });

  it('a character that cannot be read throws; nobody to give the world to drops it', () => {
    expect(() => openPlayer({ ...heirOf().heir, character: null as never }, at)).toThrow();
    const d = v1();
    splitV1(d.state.world, null);
    expect(JSON.stringify(d.state.world)).not.toContain('"player"');
    expect(pickHeir([])).toBeNull();
  });
});
